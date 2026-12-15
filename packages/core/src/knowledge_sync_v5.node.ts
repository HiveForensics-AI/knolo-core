import { readFileSync } from 'node:fs';
import {
  DurableKnowledgeStoreLockV5,
  type DurableKnowledgeStoreOptionsV5,
} from './durable_store_lock.node.js';
import {
  deserializeKnowledgeSyncReplayStateV1,
  KnowledgeSyncReplayCacheV1,
  serializeKnowledgeSyncReplayStateV1,
  type KnowledgeSyncReplayStateV1,
} from './knowledge_sync_exchange_v5.js';

export type DurableKnowledgeSyncReplayStoreOptionsV1 =
  DurableKnowledgeStoreOptionsV5 & { maxEntries?: number };

export class DurableKnowledgeSyncReplayStoreV5 {
  readonly replayCache: KnowledgeSyncReplayCacheV1;
  private closed = false;

  private constructor(
    private readonly lock: DurableKnowledgeStoreLockV5,
    replayCache: KnowledgeSyncReplayCacheV1
  ) {
    this.replayCache = replayCache;
  }

  static open(
    filePath: string,
    options: DurableKnowledgeSyncReplayStoreOptionsV1 = {}
  ): DurableKnowledgeSyncReplayStoreV5 {
    const lock = DurableKnowledgeStoreLockV5.acquire(
      filePath,
      'V5 sync replay store',
      options
    );
    try {
      const state = deserializeKnowledgeSyncReplayStateV1(
        new Uint8Array(readFileSync(filePath))
      );
      if (
        options.maxEntries !== undefined &&
        options.maxEntries !== state.maxEntries
      )
        throw new Error('V5 durable sync replay capacity mismatch.');
      const cache = KnowledgeSyncReplayCacheV1.fromState(state, {
        onChange: (next) =>
          lock.write(serializeKnowledgeSyncReplayStateV1(next)),
      });
      return new DurableKnowledgeSyncReplayStoreV5(lock, cache);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        lock.release();
        throw error;
      }
      try {
        const cache = new KnowledgeSyncReplayCacheV1({
          maxEntries: options.maxEntries ?? 1024,
          onChange: (next) =>
            lock.write(serializeKnowledgeSyncReplayStateV1(next)),
        });
        lock.write(serializeKnowledgeSyncReplayStateV1(cache.snapshot()));
        return new DurableKnowledgeSyncReplayStoreV5(lock, cache);
      } catch (initialError) {
        lock.release();
        throw initialError;
      }
    }
  }

  snapshot(): KnowledgeSyncReplayStateV1 {
    this.assertOpen();
    return this.replayCache.snapshot();
  }
  get size(): number {
    this.assertOpen();
    return this.replayCache.size;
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
  private assertOpen(): void {
    if (this.closed) throw new Error('V5 durable sync replay store is closed.');
    this.lock.assertActive();
  }
}
