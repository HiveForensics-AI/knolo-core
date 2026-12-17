import { readFileSync } from 'node:fs';
import {
  DurableKnowledgeStoreLockV5,
  type DurableKnowledgeStoreOptionsV5,
} from './durable_store_lock.node.js';
import {
  mountKnowledgeImageV5,
  type KnowledgeImageV5,
} from './knowledge_image_v5.js';
import {
  createKnowledgeQueryIndexV5,
  deserializeKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
  verifyKnowledgeQueryIndexV5,
  type KnowledgeQueryIndexV1,
} from './knowledge_query_index_v5.js';
import {
  appendKnowledgeQueryHistoryV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
  type KnowledgeQueryHistoryV1,
} from './knowledge_query_history_v5.js';
import type { KnowledgeQueryResultV1 } from './knowledge_query_v5.js';

export class DurableKnowledgeQueryIndexStoreV5 {
  private closed = false;
  private constructor(
    private readonly lock: DurableKnowledgeStoreLockV5,
    private current: KnowledgeQueryIndexV1
  ) {}

  static open(
    filePath: string,
    imageInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
    initial?: KnowledgeQueryIndexV1,
    options: DurableKnowledgeStoreOptionsV5 = {}
  ): DurableKnowledgeQueryIndexStoreV5 {
    const image = isImage(imageInput)
      ? imageInput
      : mountKnowledgeImageV5(imageInput);
    const lock = DurableKnowledgeStoreLockV5.acquire(
      filePath,
      'V5 query store',
      options
    );
    try {
      const bytes = readFileSync(filePath);
      const index = deserializeKnowledgeQueryIndexV1(new Uint8Array(bytes));
      verifyKnowledgeQueryIndexV5(image, index);
      return new DurableKnowledgeQueryIndexStoreV5(lock, index);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        lock.release();
        throw error;
      }
      try {
        const index = initial ?? createKnowledgeQueryIndexV5(image);
        verifyKnowledgeQueryIndexV5(image, index);
        const store = new DurableKnowledgeQueryIndexStoreV5(lock, index);
        store.persist(index);
        return store;
      } catch (initialError) {
        lock.release();
        throw initialError;
      }
    }
  }

  snapshot(): KnowledgeQueryIndexV1 {
    this.assertOpen();
    return cloneIndex(this.current);
  }
  get indexRoot(): string {
    this.assertOpen();
    return this.current.indexRoot;
  }

  refresh(
    imageInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
  ): KnowledgeQueryIndexV1 {
    this.assertOpen();
    const image = isImage(imageInput)
      ? imageInput
      : mountKnowledgeImageV5(imageInput);
    if (image.stateRoot === this.current.stateRoot) return this.snapshot();
    const next = createKnowledgeQueryIndexV5(image);
    this.persist(next);
    this.current = next;
    return this.snapshot();
  }

  renewLease(ttlMs?: number) {
    this.assertOpen();
    return this.lock.renew(ttlMs);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.lock.release();
  }

  private persist(index: KnowledgeQueryIndexV1): void {
    this.lock.write(serializeKnowledgeQueryIndexV1(index));
  }
  private assertOpen(): void {
    if (this.closed) throw new Error('V5 durable query index store is closed.');
    this.lock.assertActive();
  }
}

export class DurableKnowledgeQueryHistoryStoreV5 {
  private closed = false;
  private constructor(
    private readonly lock: DurableKnowledgeStoreLockV5,
    private current: KnowledgeQueryHistoryV1
  ) {}

  static open(
    filePath: string,
    initial?: KnowledgeQueryHistoryV1,
    options: DurableKnowledgeStoreOptionsV5 = {}
  ): DurableKnowledgeQueryHistoryStoreV5 {
    const lock = DurableKnowledgeStoreLockV5.acquire(
      filePath,
      'V5 query store',
      options
    );
    try {
      const bytes = readFileSync(filePath);
      const history = deserializeKnowledgeQueryHistoryV1(new Uint8Array(bytes));
      return new DurableKnowledgeQueryHistoryStoreV5(lock, history);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        lock.release();
        throw error;
      }
      try {
        const history = initial ?? createKnowledgeQueryHistoryV5();
        verifyKnowledgeQueryHistoryV5(history);
        const store = new DurableKnowledgeQueryHistoryStoreV5(lock, history);
        store.persist(history);
        return store;
      } catch (initialError) {
        lock.release();
        throw initialError;
      }
    }
  }

  snapshot(): KnowledgeQueryHistoryV1 {
    this.assertOpen();
    return cloneHistory(this.current);
  }
  get historyRoot(): string {
    this.assertOpen();
    return this.current.historyRoot;
  }

  append(result: KnowledgeQueryResultV1, at: number): KnowledgeQueryHistoryV1 {
    this.assertOpen();
    const next = appendKnowledgeQueryHistoryV5(this.current, result, at);
    this.persist(next);
    this.current = next;
    return this.snapshot();
  }

  renewLease(ttlMs?: number) {
    this.assertOpen();
    return this.lock.renew(ttlMs);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.lock.release();
  }

  private persist(history: KnowledgeQueryHistoryV1): void {
    this.lock.write(serializeKnowledgeQueryHistoryV1(history));
  }
  private assertOpen(): void {
    if (this.closed)
      throw new Error('V5 durable query history store is closed.');
    this.lock.assertActive();
  }
}

function isImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): input is KnowledgeImageV5 {
  return (
    typeof input === 'object' &&
    input !== null &&
    'stateRoot' in input &&
    'objects' in input
  );
}
function cloneIndex(index: KnowledgeQueryIndexV1): KnowledgeQueryIndexV1 {
  return deserializeKnowledgeQueryIndexV1(
    serializeKnowledgeQueryIndexV1(index)
  );
}
function cloneHistory(
  history: KnowledgeQueryHistoryV1
): KnowledgeQueryHistoryV1 {
  return deserializeKnowledgeQueryHistoryV1(
    serializeKnowledgeQueryHistoryV1(history)
  );
}
