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
import { dirname } from 'node:path';
import { types } from 'node:util';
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

const MAX_QUERY_STORE_BYTES = 64 * 1024 * 1024;
const READ_CHUNK_BYTES = 65536;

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
    assertStorePathNotDirectoryOrSymlink(
      filePath,
      'V5 durable query index store'
    );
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
    assertStorePathNotDirectoryOrSymlink(
      filePath,
      'V5 durable query history store'
    );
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
    filePath === '..' ||
    filePath.endsWith('/.') ||
    filePath.endsWith('\\.') ||
    filePath.endsWith('/..') ||
    filePath.endsWith('\\..')
  ) {
    throw new Error(
      `${label} filePath must name a file rather than a directory path.`
    );
  }
}

function assertStorePathNotDirectoryOrSymlink(
  filePath: string,
  label: string
): void {
  let st: ReturnType<typeof lstatSync>;
  try {
    st = lstatSync(filePath, { bigint: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  if (st.isDirectory()) {
    throw new Error(
      `${label} filePath must name a file rather than a directory path: ${filePath}.`
    );
  }
  if (st.isSymbolicLink() || !st.isFile()) {
    throw new Error(`${label} path is not a regular file: ${filePath}.`);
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
  const lstat = lstatSync(filePath, { bigint: true });
  if (lstat.isSymbolicLink() || !lstat.isFile()) {
    throw new Error(`${label} path is not a regular file: ${filePath}.`);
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
      throw new Error(`${label} path is not a regular file: ${filePath}.`);
    }
    throw error;
  }
  try {
    const stat = fstatSync(fd, { bigint: true });
    if (!stat.isFile()) {
      throw new Error(`${label} path is not a regular file: ${filePath}.`);
    }
    const sameDev =
      lstat.dev === 0n || stat.dev === 0n || lstat.dev === stat.dev;
    if (
      !sameDev ||
      (lstat.ino !== 0n && stat.ino !== 0n && lstat.ino !== stat.ino)
    ) {
      throw new Error(`${label} path changed during open: ${filePath}.`);
    }
    if (stat.size > BigInt(MAX_QUERY_STORE_BYTES)) {
      throw new Error(`${label} exceeds ${MAX_QUERY_STORE_BYTES} bytes.`);
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    const scratch = new Uint8Array(READ_CHUNK_BYTES);
    while (true) {
      const remaining = MAX_QUERY_STORE_BYTES + 1 - total;
      const toRead = Math.min(remaining, scratch.byteLength);
      const bytesRead = readSync(fd, scratch, 0, toRead, null);
      if (bytesRead <= 0) break;
      total += bytesRead;
      if (total > MAX_QUERY_STORE_BYTES) {
        throw new Error(`${label} exceeds ${MAX_QUERY_STORE_BYTES} bytes.`);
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

function hasOwn(obj: object, key: string): boolean {
  return REFLECT_APPLY(HAS_OWN, obj, [key]);
}

function hasExoticBrand(value: object): boolean {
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function resolveKnowledgeImage(
  input: KnowledgeImageV5 | ArrayBufferLike | Uint8Array
): KnowledgeImageV5 {
  if (isPlainObject(input)) {
    let rawBytes: unknown;
    let hasBytes = false;
    try {
      if (hasOwn(input, 'bytes')) {
        hasBytes = true;
        rawBytes = input.bytes;
      }
    } catch {
      throw new Error('Malformed V5 knowledge image input.');
    }
    if (hasBytes) {
      return mountKnowledgeImageV5(rawBytes as Uint8Array);
    }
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
