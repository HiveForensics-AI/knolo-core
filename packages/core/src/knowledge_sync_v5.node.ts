import { storeFileError } from './store_file.node.js';
import {
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  readSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { writeFileDurablySync } from './durable_write.node.js';
import {
  deserializeKnowledgeSyncReplayStateV1,
  KnowledgeSyncReplayCacheV1,
  serializeKnowledgeSyncReplayStateV1,
  type KnowledgeSyncReplayStateV1,
} from './knowledge_sync_exchange_v5.js';

export type DurableKnowledgeSyncReplayStoreOptionsV1 = { maxEntries?: number };

type ReplayStoreGuard = { closed: boolean };

const MAX_REPLAY_STORE_BYTES = 16 * 1024 * 1024;
const READ_CHUNK_BYTES = 8192;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function readReplayState(filePath: string): KnowledgeSyncReplayStateV1 {
  try {
    return deserializeKnowledgeSyncReplayStateV1(
      readRegularFileBounded(filePath)
    );
  } catch (error) {
    throw storeFileError(error, 'V5 durable sync replay store', filePath);
  }
}

function parseFilePath(filePath: unknown): string {
  if (
    typeof filePath !== 'string' ||
    filePath.trim().length === 0 ||
    filePath.includes('\0')
  ) {
    throw new Error(
      'V5 durable sync replay store path must be a non-empty string without NUL bytes.'
    );
  }
  return resolve(filePath);
}

function parseMaxEntriesOption(options: unknown): number | undefined {
  if (options === undefined) return undefined;
  if (!isPlainRecord(options)) {
    throw new Error(
      'V5 durable sync replay store options must be a plain object.'
    );
  }
  if (!REFLECT_APPLY(HAS_OWN, options, ['maxEntries'])) return undefined;
  const rawMaxEntries = options.maxEntries;
  if (rawMaxEntries === undefined) return undefined;
  if (
    typeof rawMaxEntries !== 'number' ||
    !Number.isSafeInteger(rawMaxEntries) ||
    Object.is(rawMaxEntries, -0) ||
    rawMaxEntries <= 0
  ) {
    throw new Error(
      'V5 durable sync replay store maxEntries capacity must be a positive safe integer.'
    );
  }
  return rawMaxEntries;
}

/**
 * A full store refuses every new request until old ones expire, so a host must
 * be able to raise the capacity of the store that it has. All entries stay, and
 * the file gets the new capacity with the next change.
 */
function largerReplayCache(
  state: KnowledgeSyncReplayStateV1,
  maxEntries: number,
  onChange: (next: KnowledgeSyncReplayStateV1) => void
): KnowledgeSyncReplayCacheV1 {
  if (maxEntries < state.maxEntries) {
    throw new Error(
      `V5 durable sync replay capacity mismatch. The store has the capacity ${state.maxEntries}: open it with this maxEntries or a larger one.`
    );
  }
  return new KnowledgeSyncReplayCacheV1(
    { maxEntries, onChange },
    state.entries
  );
}

function readRegularFileBounded(filePath: string): Uint8Array {
  const fd = openSync(filePath, 'r');
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) {
      throw new Error(
        `V5 durable sync replay store path is not a regular file: ${filePath}.`
      );
    }
    if (stat.size > MAX_REPLAY_STORE_BYTES) {
      throw new Error(
        `V5 durable sync replay store exceeds ${MAX_REPLAY_STORE_BYTES} bytes.`
      );
    }
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const remaining = MAX_REPLAY_STORE_BYTES + 1 - total;
      const scratch = Buffer.alloc(Math.min(remaining, READ_CHUNK_BYTES));
      const bytesRead = readSync(fd, scratch, 0, scratch.length, null);
      if (bytesRead <= 0) break;
      total += bytesRead;
      if (total > MAX_REPLAY_STORE_BYTES) {
        throw new Error(
          `V5 durable sync replay store exceeds ${MAX_REPLAY_STORE_BYTES} bytes.`
        );
      }
      chunks.push(Buffer.from(scratch.subarray(0, bytesRead)));
    }
    return new Uint8Array(Buffer.concat(chunks, total));
  } finally {
    closeSync(fd);
  }
}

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
    const resolvedPath = parseFilePath(filePath);
    const maxEntries = parseMaxEntriesOption(options);
    const lockPath = acquireLock(resolvedPath);
    // The cache outlives close(). Once the lock is released another process may
    // own the file, so a closed store must refuse to persist replay state.
    const guard: ReplayStoreGuard = { closed: false };
    const persist = (next: KnowledgeSyncReplayStateV1): void => {
      if (guard.closed)
        throw new Error('V5 durable sync replay store is closed.');
      writeFileDurablySync(
        resolvedPath,
        serializeKnowledgeSyncReplayStateV1(next)
      );
    };
    try {
      const state = readReplayState(resolvedPath);
      if (maxEntries !== undefined && maxEntries !== state.maxEntries)
        return new DurableKnowledgeSyncReplayStoreV5(
          resolvedPath,
          largerReplayCache(state, maxEntries, persist),
          guard
        );
      const cache = KnowledgeSyncReplayCacheV1.fromState(state, {
        onChange: persist,
      });
      return new DurableKnowledgeSyncReplayStoreV5(resolvedPath, cache, guard);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        rmSync(lockPath, { force: true });
        throw error;
      }
      try {
        const cache = new KnowledgeSyncReplayCacheV1({
          maxEntries: maxEntries ?? 1024,
          onChange: persist,
        });
        persist(cache.snapshot());
        return new DurableKnowledgeSyncReplayStoreV5(
          resolvedPath,
          cache,
          guard
        );
      } catch (initialError) {
        rmSync(lockPath, { force: true });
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
    if (this.guard.closed)
      throw new Error('V5 durable sync replay store is closed.');
  }
}

function acquireLock(filePath: string): string {
  const lockPath = `${filePath}.lock`;
  mkdirSync(dirname(filePath), { recursive: true });
  let fd: number | null = null;
  try {
    fd = openSync(lockPath, 'wx');
    writeFileSync(fd, `${process.pid}\n`, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(`V5 sync replay store is already locked: ${filePath}.`);
    }
    rmSync(lockPath, { force: true });
    throw error;
  } finally {
    if (fd !== null) closeSync(fd);
  }
  return lockPath;
}
