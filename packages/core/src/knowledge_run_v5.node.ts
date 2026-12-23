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
import { basename, dirname } from 'node:path';
import { types } from 'node:util';
import { writeFileDurablySync } from './durable_write.node.js';
import {
  V5_MAX_CBOR_DEPTH,
  canonicalCbor,
  type CborValue,
} from './knowledge_image_v5.js';
import {
  checkpointKnowledgeRunV1,
  completeKnowledgeRunV1,
  deserializeKnowledgeRunV1,
  failKnowledgeRunV1,
  resumeKnowledgeRunV1,
  serializeKnowledgeRunV1,
  startKnowledgeRunV1,
  type KnowledgeRunStateV1,
  type KnowledgeRunV1,
} from './knowledge_run_v5.js';

export class DurableKnowledgeRunStoreV5 {
  private readonly lockPath: string;
  private closed = false;

  private constructor(
    private readonly filePath: string,
    private current: KnowledgeRunV1
  ) {
    this.lockPath = `${filePath}.lock`;
  }

  static open(
    filePath: string,
    initial?: KnowledgeRunV1
  ): DurableKnowledgeRunStoreV5 {
    validateStoreFilePath(filePath, 'V5 durable run store');
    const lockPath = `${filePath}.lock`;
    mkdirSync(dirname(filePath), { recursive: true });
    acquireLock(lockPath, filePath, 'V5 run store');
    try {
      const bytes = readRegularFileSync(filePath, 'V5 durable run store');
      const run = deserializeKnowledgeRunV1(bytes);
      return new DurableKnowledgeRunStoreV5(filePath, run);
    } catch (error) {
      if (
        (error as NodeJS.ErrnoException).code !== 'ENOENT' ||
        initial === undefined
      ) {
        releaseLockQuietly(lockPath);
        throw error;
      }
      try {
        const verified = snapshotVerifiedRun(initial);
        const store = new DurableKnowledgeRunStoreV5(filePath, verified);
        store.persist(verified);
        return store;
      } catch (initialError) {
        releaseLockQuietly(lockPath);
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
    const verified = snapshotVerifiedRun(next);
    if (
      verified.runId !== this.current.runId ||
      verified.sequence < this.current.sequence ||
      !hasEventPrefix(this.current, verified)
    ) {
      throw new Error(
        'V5 durable run update does not extend the current run journal.'
      );
    }
    this.persist(verified);
    this.current = verified;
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

  close(): void {
    if (this.closed) return;
    this.closed = true;
    rmSync(this.lockPath, { force: true });
  }

  private persist(run: KnowledgeRunV1): void {
    writeFileDurablySync(this.filePath, serializeKnowledgeRunV1(run));
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('V5 durable run store is closed.');
  }
}

const LONE_SURROGATE_RE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

function validateStoreFilePath(filePath: string, label: string): void {
  if (
    typeof filePath !== 'string' ||
    filePath.trim().length === 0 ||
    filePath.includes('\0') ||
    LONE_SURROGATE_RE.test(filePath)
  ) {
    throw new Error(
      `${label} filePath must be a non-empty string without NUL bytes.`
    );
  }
  const base = basename(filePath);
  if (
    filePath.endsWith('/') ||
    filePath.endsWith('\\') ||
    filePath === '.' ||
    filePath === '..' ||
    base === '' ||
    base === '.' ||
    base === '..'
  ) {
    throw new Error(
      `${label} filePath must name a file rather than a directory path.`
    );
  }
}

function acquireLock(lockPath: string, filePath: string, label: string): void {
  let created = false;
  try {
    const lockFd = openSync(lockPath, 'wx');
    created = true;
    try {
      writeFileSync(lockFd, `${process.pid}\n`, 'utf8');
    } finally {
      closeSync(lockFd);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(`${label} is already locked: ${filePath}.`);
    }
    if (created) releaseLockQuietly(lockPath);
    throw error;
  }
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

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (
  Error as ErrorConstructor & { isError?: (v: unknown) => boolean }
).isError;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function hasBuiltinBrand(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(TYPED_ARRAY_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value)
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
  } catch {
    return false;
  }
  let proto: object | null;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    let parent: object | null;
    try {
      parent = Object.getPrototypeOf(proto);
    } catch {
      return false;
    }
    if (parent !== null) return false;
  }
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value)) {
    return false;
  }
  if (value instanceof Error) return false;
  try {
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  if (hasBuiltinBrand(value)) return false;
  return true;
}

function hasOwn(obj: object, key: PropertyKey): boolean {
  return HAS_OWN.call(obj, key);
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (!types.isArrayBuffer(buffer)) return false;
  if (
    ARRAY_BUFFER_DETACHED &&
    Reflect.apply(ARRAY_BUFFER_DETACHED, buffer, []) === true
  ) {
    return true;
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyIntrinsicUint8Array(value: Uint8Array): Uint8Array {
  const buffer = TYPED_ARRAY_BUFFER
    ? (Reflect.apply(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
    : value.buffer;
  if (isDetachedArrayBuffer(buffer)) {
    throw new Error('Malformed V5 durable run.');
  }
  const byteOffset = TYPED_ARRAY_BYTE_OFFSET
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_OFFSET, value, []))
    : value.byteOffset;
  const byteLength = TYPED_ARRAY_BYTE_LENGTH
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_LENGTH, value, []))
    : value.byteLength;
  let view: Uint8Array;
  try {
    view = new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new Error('Malformed V5 durable run.');
  }
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

function snapshotValue(
  value: unknown,
  depth: number,
  active: Set<object>
): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (types.isUint8Array(value)) {
    return copyIntrinsicUint8Array(value);
  }
  if (depth > V5_MAX_CBOR_DEPTH + 8) {
    throw new Error('Malformed V5 durable run.');
  }
  if (typeof value !== 'object') {
    throw new Error('Malformed V5 durable run.');
  }
  if (active.has(value)) {
    throw new Error('Malformed V5 durable run.');
  }
  active.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      const copy: unknown[] = new Array(len);
      for (let i = 0; i < len; i += 1) {
        if (value.length !== len || !hasOwn(value, i)) {
          throw new Error('Malformed V5 durable run.');
        }
        copy[i] = snapshotValue(value[i], depth + 1, active);
      }
      if (value.length !== len) {
        throw new Error('Malformed V5 durable run.');
      }
      return copy;
    }
    if (!isPlainObject(value)) {
      throw new Error('Malformed V5 durable run.');
    }
    const copy: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      Object.defineProperty(copy, key, {
        value: snapshotValue(value[key], depth + 1, active),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return copy;
  } finally {
    active.delete(value);
  }
}

function snapshotVerifiedRun(input: unknown): KnowledgeRunV1 {
  if (!isPlainObject(input)) {
    throw new Error('Malformed V5 durable run.');
  }
  const snapped = snapshotValue(input, 0, new Set<object>()) as KnowledgeRunV1;
  return deserializeKnowledgeRunV1(serializeKnowledgeRunV1(snapped));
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
