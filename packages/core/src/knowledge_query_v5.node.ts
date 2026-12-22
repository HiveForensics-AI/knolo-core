import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { writeFileDurablySync } from './durable_write.node.js';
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
    private readonly filePath: string,
    private current: KnowledgeQueryIndexV1
  ) {}

  static open(
    filePath: string,
    imageInput: KnowledgeImageV5 | ArrayBufferLike | Uint8Array,
    initial?: KnowledgeQueryIndexV1
  ): DurableKnowledgeQueryIndexStoreV5 {
    validateStoreFilePath(filePath, 'V5 durable query index store');
    const image = resolveKnowledgeImage(imageInput);
    const lockPath = acquireLock(filePath);
    try {
      const bytes = readRegularFileSync(
        filePath,
        'V5 durable query index store'
      );
      const index = deserializeKnowledgeQueryIndexV1(bytes);
      verifyKnowledgeQueryIndexV5(image, index);
      return new DurableKnowledgeQueryIndexStoreV5(filePath, index);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        releaseLockQuietly(lockPath);
        throw error;
      }
      try {
        const raw = initial ?? createKnowledgeQueryIndexV5(image);
        const index = cloneIndex(raw);
        verifyKnowledgeQueryIndexV5(image, index);
        const store = new DurableKnowledgeQueryIndexStoreV5(filePath, index);
        store.persist(index);
        return store;
      } catch (initialError) {
        releaseLockQuietly(lockPath);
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
    const image = resolveKnowledgeImage(imageInput);
    if (image.stateRoot === this.current.stateRoot) return this.snapshot();
    const next = createKnowledgeQueryIndexV5(image);
    this.persist(next);
    this.current = next;
    return this.snapshot();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    rmSync(`${this.filePath}.lock`, { force: true });
  }

  private persist(index: KnowledgeQueryIndexV1): void {
    writeFileDurablySync(this.filePath, serializeKnowledgeQueryIndexV1(index));
  }
  private assertOpen(): void {
    if (this.closed) throw new Error('V5 durable query index store is closed.');
  }
}

export class DurableKnowledgeQueryHistoryStoreV5 {
  private closed = false;
  private constructor(
    private readonly filePath: string,
    private current: KnowledgeQueryHistoryV1
  ) {}

  static open(
    filePath: string,
    initial?: KnowledgeQueryHistoryV1
  ): DurableKnowledgeQueryHistoryStoreV5 {
    validateStoreFilePath(filePath, 'V5 durable query history store');
    const lockPath = acquireLock(filePath);
    try {
      const bytes = readRegularFileSync(
        filePath,
        'V5 durable query history store'
      );
      const history = deserializeKnowledgeQueryHistoryV1(bytes);
      return new DurableKnowledgeQueryHistoryStoreV5(filePath, history);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        releaseLockQuietly(lockPath);
        throw error;
      }
      try {
        const raw = initial ?? createKnowledgeQueryHistoryV5();
        const history = cloneHistory(raw);
        verifyKnowledgeQueryHistoryV5(history);
        const store = new DurableKnowledgeQueryHistoryStoreV5(
          filePath,
          history
        );
        store.persist(history);
        return store;
      } catch (initialError) {
        releaseLockQuietly(lockPath);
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

  close(): void {
    if (this.closed) return;
    this.closed = true;
    rmSync(`${this.filePath}.lock`, { force: true });
  }

  private persist(history: KnowledgeQueryHistoryV1): void {
    writeFileDurablySync(
      this.filePath,
      serializeKnowledgeQueryHistoryV1(history)
    );
  }
  private assertOpen(): void {
    if (this.closed)
      throw new Error('V5 durable query history store is closed.');
  }
}

function validateStoreFilePath(filePath: string, label: string): void {
  if (
    typeof filePath !== 'string' ||
    filePath.trim().length === 0 ||
    filePath.includes('\0')
  ) {
    throw new Error(
      `${label} filePath must be a non-empty string without NUL bytes.`
    );
  }
  if (
    filePath.endsWith('/') ||
    filePath.endsWith('\\') ||
    filePath === '.' ||
    filePath === '..'
  ) {
    throw new Error(
      `${label} filePath must name a file rather than a directory path.`
    );
  }
}

function acquireLock(filePath: string): string {
  const lockPath = `${filePath}.lock`;
  mkdirSync(dirname(filePath), { recursive: true });
  let created = false;
  try {
    const fd = openSync(lockPath, 'wx');
    created = true;
    try {
      writeFileSync(fd, `${process.pid}\n`, 'utf8');
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(`V5 query store is already locked: ${filePath}.`);
    }
    if (created) releaseLockQuietly(lockPath);
    throw error;
  }
  return lockPath;
}

function releaseLockQuietly(lockPath: string): void {
  try {
    rmSync(lockPath, { force: true });
  } catch {
    // Preserve the original failure.
  }
}

function readRegularFileSync(filePath: string, label: string): Uint8Array {
  const flags = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);
  let fd: number;
  try {
    fd = openSync(filePath, flags);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EISDIR') {
      throw new Error(`${label} path is not a regular file: ${filePath}.`);
    }
    throw error;
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) {
      throw new Error(`${label} path is not a regular file: ${filePath}.`);
    }
    return new Uint8Array(readFileSync(fd));
  } finally {
    closeSync(fd);
  }
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (ArrayBuffer.isView(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function resolveKnowledgeImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  if (isPlainObject(input) && hasOwn(input, 'bytes')) {
    return mountKnowledgeImageV5(input.bytes as Uint8Array);
  }
  return mountKnowledgeImageV5(input as ArrayBufferLike | Uint8Array);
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
