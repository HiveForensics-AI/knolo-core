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
  deserializeKnowledgeSyncReplayStateV1,
  KnowledgeSyncReplayCacheV1,
  serializeKnowledgeSyncReplayStateV1,
  type KnowledgeSyncReplayStateV1,
} from './knowledge_sync_exchange_v5.js';

export type DurableKnowledgeSyncReplayStoreOptionsV1 = { maxEntries?: number };

type ReplayStoreGuard = { closed: boolean };

export class DurableKnowledgeSyncReplayStoreV5 {
  readonly replayCache: KnowledgeSyncReplayCacheV1;

  private constructor(
    private readonly filePath: string,
    replayCache: KnowledgeSyncReplayCacheV1,
    private readonly guard: ReplayStoreGuard
  ) {
    this.replayCache = replayCache;
  }

  static open(
    filePath: string,
    options: DurableKnowledgeSyncReplayStoreOptionsV1 = {}
  ): DurableKnowledgeSyncReplayStoreV5 {
    validateStoreFilePath(filePath, 'V5 durable sync replay store');
    if (!isPlainObject(options)) {
      throw new Error(
        'V5 durable sync replay store options must be a plain object.'
      );
    }
    const rawMaxEntries = ownField(options, 'maxEntries');
    if (
      rawMaxEntries !== undefined &&
      (typeof rawMaxEntries !== 'number' ||
        !Number.isSafeInteger(rawMaxEntries) ||
        rawMaxEntries < 1 ||
        Object.is(rawMaxEntries, -0))
    ) {
      throw new Error(
        'V5 sync replay cache capacity must be a positive safe integer.'
      );
    }
    const maxEntries = rawMaxEntries as number | undefined;
    const lockPath = acquireLock(filePath);
    // The cache outlives close(). Once the lock is released another process may
    // own the file, so a closed store must refuse to persist replay state.
    const guard: ReplayStoreGuard = { closed: false };
    const persist = (next: KnowledgeSyncReplayStateV1): void => {
      if (guard.closed) {
        throw new Error('V5 durable sync replay store is closed.');
      }
      writeFileDurablySync(filePath, serializeKnowledgeSyncReplayStateV1(next));
    };
    try {
      const bytes = readRegularFileSync(
        filePath,
        'V5 durable sync replay store'
      );
      const state = deserializeKnowledgeSyncReplayStateV1(bytes);
      if (maxEntries !== undefined && maxEntries !== state.maxEntries) {
        throw new Error('V5 durable sync replay capacity mismatch.');
      }
      const cache = KnowledgeSyncReplayCacheV1.fromState(state, {
        onChange: persist,
      });
      return new DurableKnowledgeSyncReplayStoreV5(filePath, cache, guard);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        releaseLockQuietly(lockPath);
        throw error;
      }
      try {
        const cache = new KnowledgeSyncReplayCacheV1({
          maxEntries: maxEntries ?? 1024,
          onChange: persist,
        });
        persist(cache.snapshot());
        return new DurableKnowledgeSyncReplayStoreV5(filePath, cache, guard);
      } catch (initialError) {
        releaseLockQuietly(lockPath);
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
  close(): void {
    if (this.guard.closed) return;
    this.guard.closed = true;
    rmSync(`${this.filePath}.lock`, { force: true });
  }
  private assertOpen(): void {
    if (this.guard.closed) {
      throw new Error('V5 durable sync replay store is closed.');
    }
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
      throw new Error(`V5 sync replay store is already locked: ${filePath}.`);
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (ArrayBuffer.isView(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}
