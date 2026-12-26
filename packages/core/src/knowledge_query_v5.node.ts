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
  appendKnowledgeQueryHistoryBatchV5,
  appendKnowledgeQueryHistoryV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
  type KnowledgeQueryHistoryAppendV5,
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

  /** Validate a whole page before publishing one durable history snapshot. */
  appendBatch(
    additions: readonly KnowledgeQueryHistoryAppendV5[]
  ): KnowledgeQueryHistoryV1 {
    this.assertOpen();
    const next = appendKnowledgeQueryHistoryBatchV5(this.current, additions);
    if (next.entries.length === this.current.entries.length)
      return this.snapshot();

    // The input plans, the store and the returned snapshot have independent lifetimes.
    const bytes = serializeKnowledgeQueryHistoryV1(next);
    const stored = deserializeKnowledgeQueryHistoryV1(bytes);
    const snapshot = structuredClone(stored);
    writeFileDurablySync(this.filePath, bytes);
    this.current = stored;
    return snapshot;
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


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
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
