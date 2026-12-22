import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { durableFilePath, writeFileDurablySync } from './durable_write.node.js';
import {
  deserializeKnowledgeSyncReplayStateV1,
  KnowledgeSyncReplayCacheV1,
  serializeKnowledgeSyncReplayStateV1,
  type KnowledgeSyncReplayStateV1,
} from './knowledge_sync_exchange_v5.js';

export type DurableKnowledgeSyncReplayStoreOptionsV1 = { maxEntries?: number };

type ReplayStoreGuard = { closed: boolean };

export class DurableKnowledgeSyncReplayStoreV5 {
  readonly replayCache: KnowledgeSyncReplayCacheV1;

  private constructor(private readonly filePath: string, replayCache: KnowledgeSyncReplayCacheV1, private readonly guard: ReplayStoreGuard) {
    this.replayCache = replayCache;
  }

  static open(filePath: string, options: DurableKnowledgeSyncReplayStoreOptionsV1 = {}): DurableKnowledgeSyncReplayStoreV5 {
    filePath = durableFilePath(filePath);
    const lockPath = acquireLock(filePath);
    // The cache outlives close(). Once the lock is released another process may
    // own the file, so a closed store must refuse to persist replay state.
    const guard: ReplayStoreGuard = { closed: false };
    const persist = (next: KnowledgeSyncReplayStateV1): void => {
      if (guard.closed) throw new Error('V5 durable sync replay store is closed.');
      writeFileDurablySync(filePath, serializeKnowledgeSyncReplayStateV1(next));
    };
    try {
      const state = deserializeKnowledgeSyncReplayStateV1(new Uint8Array(readFileSync(filePath)));
      if (options.maxEntries !== undefined && options.maxEntries !== state.maxEntries) throw new Error('V5 durable sync replay capacity mismatch.');
      const cache = KnowledgeSyncReplayCacheV1.fromState(state, { onChange: persist });
      return new DurableKnowledgeSyncReplayStoreV5(filePath, cache, guard);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { rmSync(lockPath, { force: true }); throw error; }
      try {
        const cache = new KnowledgeSyncReplayCacheV1({
          maxEntries: options.maxEntries ?? 1024,
          onChange: persist,
        });
        persist(cache.snapshot());
        return new DurableKnowledgeSyncReplayStoreV5(filePath, cache, guard);
      } catch (initialError) {
        rmSync(lockPath, { force: true });
        throw initialError;
      }
    }
  }

  snapshot(): KnowledgeSyncReplayStateV1 { this.assertOpen(); return this.replayCache.snapshot(); }
  get size(): number { this.assertOpen(); return this.replayCache.size; }
  close(): void { if (this.guard.closed) return; this.guard.closed = true; rmSync(`${this.filePath}.lock`, { force: true }); }
  private assertOpen(): void { if (this.guard.closed) throw new Error('V5 durable sync replay store is closed.'); }
}

function acquireLock(filePath: string): string {
  const lockPath = `${filePath}.lock`;
  mkdirSync(dirname(filePath), { recursive: true });
  let fd: number;
  try { fd = openSync(lockPath, 'wx'); writeFileSync(fd, `${process.pid}\n`, 'utf8'); closeSync(fd); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error(`V5 sync replay store is already locked: ${filePath}.`); rmSync(lockPath, { force: true }); throw error; }
  return lockPath;
}
