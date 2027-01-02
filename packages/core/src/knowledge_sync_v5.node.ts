import { storeFileError } from './store_file.node.js';
import {
  closeSync,
  constants as fsConstants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { types } from 'node:util';
import { writeFileDurablySync } from './durable_write.node.js';
import {
  deserializeKnowledgeSyncReplayStateV1,
  KnowledgeSyncReplayCacheV1,
  serializeCachedKnowledgeSyncReplayStateV1,
  type KnowledgeSyncReplayStateV1,
} from './knowledge_sync_exchange_v5.js';

export type DurableKnowledgeSyncReplayStoreOptionsV1 = { maxEntries?: number };

type ReplayStoreGuard = { closed: boolean };

const MAX_REPLAY_STORE_BYTES = 16 * 1024 * 1024;
const READ_CHUNK_BYTES = 65536;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const WEAK_PROBE: object = {};
const DOM_EXCEPTION_GETTER = (() => {
  if (typeof DOMException !== 'function') return undefined;
  try {
    const stripped = Object.setPrototypeOf(new DOMException('probe'), null);
    const plain = {};
    const nullObj = Object.create(null);
    for (const prop of ['name', 'message', 'code']) {
      const desc = Object.getOwnPropertyDescriptor(
        DOMException.prototype,
        prop
      );
      if (typeof desc?.get !== 'function') continue;
      let okStripped = false;
      try {
        REFLECT_APPLY(desc.get, stripped, []);
        okStripped = true;
      } catch {
        /* try next */
      }
      if (!okStripped) continue;
      let throwsPlain = false;
      try {
        REFLECT_APPLY(desc.get, plain, []);
      } catch {
        throwsPlain = true;
      }
      let throwsNull = false;
      try {
        REFLECT_APPLY(desc.get, nullObj, []);
      } catch {
        throwsNull = true;
      }
      if (throwsPlain && throwsNull) return desc.get;
    }
  } catch {
    /* ignore */
  }
  return undefined;
})();
const DOM_EXCEPTION_BRAND_SYMBOLS: ReadonlyArray<symbol> = (() => {
  if (typeof DOMException !== 'function') return Object.freeze([]);
  try {
    return Object.freeze(
      Object.getOwnPropertySymbols(new DOMException('probe')).filter(
        (sym) => Symbol.keyFor(sym) === undefined
      )
    );
  } catch {
    return Object.freeze([]);
  }
})();

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
    if (
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isAsyncFunction(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isExternal(value) ||
      types.isCryptoKey(value) ||
      types.isKeyObject(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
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
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {
      /* not URL */
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
      return true;
    } catch {
      /* not URLSearchParams */
    }
  }
  for (let i = 0; i < DOM_EXCEPTION_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (REFLECT_APPLY(HAS_OWN, value, [DOM_EXCEPTION_BRAND_SYMBOLS[i]!])) {
        return true;
      }
    } catch {
      return true;
    }
  }
  if (DOM_EXCEPTION_GETTER) {
    try {
      REFLECT_APPLY(DOM_EXCEPTION_GETTER, value, []);
      return true;
    } catch {
      /* not DOMException */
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
  if (
    filePath.endsWith('/') ||
    filePath.endsWith('\\') ||
    filePath === '.' ||
    filePath === '..' ||
    filePath.endsWith('/.') ||
    filePath.endsWith('\\.') ||
    filePath.endsWith('/..') ||
    filePath.endsWith('\\..')
  ) {
    throw new Error(
      'V5 durable sync replay store path must name a file rather than a directory path.'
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
  let rawMaxEntries: unknown;
  try {
    if (!REFLECT_APPLY(HAS_OWN, options, ['maxEntries'])) return undefined;
    rawMaxEntries = options.maxEntries;
  } catch {
    throw new Error(
      'V5 durable sync replay store options must be a plain object.'
    );
  }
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

function assertStorePathNotDirectoryOrSymlink(filePath: string): void {
  let st: ReturnType<typeof lstatSync>;
  try {
    st = lstatSync(filePath, { bigint: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  if (st.isDirectory()) {
    throw new Error(
      `V5 durable sync replay store path must name a file rather than a directory path: ${filePath}.`
    );
  }
  if (st.isSymbolicLink() || !st.isFile()) {
    throw new Error(
      `V5 durable sync replay store path is not a regular file: ${filePath}.`
    );
  }
}

function readRegularFileBounded(filePath: string): Uint8Array {
  const lstat = lstatSync(filePath, { bigint: true });
  if (lstat.isSymbolicLink() || !lstat.isFile()) {
    throw new Error(
      `V5 durable sync replay store path is not a regular file: ${filePath}.`
    );
  }
  const flags =
    fsConstants.O_RDONLY |
    (fsConstants.O_NONBLOCK ?? 0) |
    (fsConstants.O_NOFOLLOW ?? 0);
  let fd: number;
  try {
    fd = openSync(filePath, flags);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ELOOP' || code === 'EISDIR') {
      throw new Error(
        `V5 durable sync replay store path is not a regular file: ${filePath}.`
      );
    }
    throw error;
  }
  try {
    const stat = fstatSync(fd, { bigint: true });
    if (!stat.isFile()) {
      throw new Error(
        `V5 durable sync replay store path is not a regular file: ${filePath}.`
      );
    }
    const sameDev =
      lstat.dev === 0n || stat.dev === 0n || lstat.dev === stat.dev;
    if (
      !sameDev ||
      (lstat.ino !== 0n && stat.ino !== 0n && lstat.ino !== stat.ino)
    ) {
      throw new Error(
        `V5 durable sync replay store path changed during open: ${filePath}.`
      );
    }
    if (stat.size > BigInt(MAX_REPLAY_STORE_BYTES)) {
      throw new Error(
        `V5 durable sync replay store exceeds ${MAX_REPLAY_STORE_BYTES} bytes.`
      );
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    const scratch = new Uint8Array(READ_CHUNK_BYTES);
    while (true) {
      const remaining = MAX_REPLAY_STORE_BYTES + 1 - total;
      const toRead = Math.min(remaining, scratch.byteLength);
      const bytesRead = readSync(fd, scratch, 0, toRead, null);
      if (bytesRead <= 0) break;
      total += bytesRead;
      if (total > MAX_REPLAY_STORE_BYTES) {
        throw new Error(
          `V5 durable sync replay store exceeds ${MAX_REPLAY_STORE_BYTES} bytes.`
        );
      }
      const owned = new Uint8Array(bytesRead);
      owned.set(scratch.subarray(0, bytesRead));
      chunks.push(owned);
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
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
    assertStorePathNotDirectoryOrSymlink(resolvedPath);
    const lockPath = acquireLock(resolvedPath);
    // The cache outlives close(). Once the lock is released another process may
    // own the file, so a closed store must refuse to persist replay state.
    const guard: ReplayStoreGuard = { closed: false };
    const persist = (next: KnowledgeSyncReplayStateV1): void => {
      if (guard.closed)
        throw new Error('V5 durable sync replay store is closed.');
      writeFileDurablySync(
        resolvedPath,
        serializeCachedKnowledgeSyncReplayStateV1(next)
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
        releaseLockQuietly(lockPath);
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
    if (this.guard.closed)
      throw new Error('V5 durable sync replay store is closed.');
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
