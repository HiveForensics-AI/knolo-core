import { readFileSync } from 'node:fs';
import {
  DurableKnowledgeStoreLockV5,
  type DurableKnowledgeStoreOptionsV5,
} from './durable_store_lock.node.js';
import { canonicalCbor, type CborValue } from './knowledge_image_v5.js';
import {
  checkpointKnowledgeRunV1,
  completeKnowledgeRunV1,
  deserializeKnowledgeRunV1,
  failKnowledgeRunV1,
  resumeKnowledgeRunV1,
  serializeKnowledgeRunV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunV1,
  type KnowledgeRunStateV1,
  type KnowledgeRunV1,
} from './knowledge_run_v5.js';

export class DurableKnowledgeRunStoreV5 {
  private closed = false;

  private constructor(
    private readonly lock: DurableKnowledgeStoreLockV5,
    private current: KnowledgeRunV1
  ) {}

  static open(
    filePath: string,
    initial?: KnowledgeRunV1,
    options: DurableKnowledgeStoreOptionsV5 = {}
  ): DurableKnowledgeRunStoreV5 {
    const lock = DurableKnowledgeStoreLockV5.acquire(
      filePath,
      'V5 run store',
      options
    );
    try {
      const run = deserializeKnowledgeRunV1(
        new Uint8Array(readFileSync(filePath))
      );
      return new DurableKnowledgeRunStoreV5(lock, run);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || !initial) {
        lock.release();
        throw error;
      }
      try {
        verifyKnowledgeRunV1(initial);
        const store = new DurableKnowledgeRunStoreV5(lock, cloneRun(initial));
        store.persist(store.current);
        return store;
      } catch (initialError) {
        lock.release();
        throw initialError;
      }
    }
  }

  snapshot(): KnowledgeRunV1 {
    this.assertOpen();
    return cloneRun(this.current);
  }

  get runId(): string {
    this.assertOpen();
    return this.current.runId;
  }
  get runRoot(): string {
    this.assertOpen();
    return this.current.runRoot;
  }

  update(next: KnowledgeRunV1): KnowledgeRunV1 {
    this.assertOpen();
    verifyKnowledgeRunV1(next);
    if (
      next.runId !== this.current.runId ||
      next.sequence < this.current.sequence ||
      !hasEventPrefix(this.current, next)
    )
      throw new Error(
        'V5 durable run update does not extend the current run journal.'
      );
    this.persist(next);
    this.current = cloneRun(next);
    return this.snapshot();
  }

  start(at: number): KnowledgeRunV1 {
    return this.update(startKnowledgeRunV1(this.current, at));
  }
  checkpoint(state: KnowledgeRunStateV1, at: number): KnowledgeRunV1 {
    return this.update(checkpointKnowledgeRunV1(this.current, state, at));
  }
  resume(at: number): KnowledgeRunV1 {
    return this.update(resumeKnowledgeRunV1(this.current, at));
  }
  complete(result: KnowledgeRunStateV1 = {}, at: number): KnowledgeRunV1 {
    return this.update(completeKnowledgeRunV1(this.current, result, at));
  }
  fail(error: string, at: number): KnowledgeRunV1 {
    return this.update(failKnowledgeRunV1(this.current, error, at));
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

  private persist(run: KnowledgeRunV1): void {
    this.lock.write(serializeKnowledgeRunV1(run));
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('V5 durable run store is closed.');
    this.lock.assertActive();
  }
}

function cloneRun(run: KnowledgeRunV1): KnowledgeRunV1 {
  return deserializeKnowledgeRunV1(serializeKnowledgeRunV1(run));
}

function hasEventPrefix(
  current: KnowledgeRunV1,
  next: KnowledgeRunV1
): boolean {
  return current.events.every((event, index) =>
    bytesEqual(
      canonicalCbor(event as unknown as CborValue),
      canonicalCbor(next.events[index] as unknown as CborValue)
    )
  );
}

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.length === right.length &&
    left.every((byte, index) => byte === right[index])
  );
}
