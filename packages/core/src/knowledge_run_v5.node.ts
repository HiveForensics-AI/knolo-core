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
  ownKnowledgeRunStepV1,
  ownKnowledgeRunV1,
  recordKnowledgeRunToolCallV1,
  recordKnowledgeRunToolResultV1,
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
      const run = ownKnowledgeRunV1(deserializeKnowledgeRunV1(bytes));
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
    return deserializeKnowledgeRunV1(serializeKnowledgeRunV1(this.current));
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
    return this.commit(verified);
  }

  start(at: number): KnowledgeRunV1 {
    return this.step(startKnowledgeRunV1(this.current, at));
  }
  checkpoint(state: KnowledgeRunStateV1, at: number): KnowledgeRunV1 {
    return this.step(checkpointKnowledgeRunV1(this.current, state, at));
  }
  resume(at: number): KnowledgeRunV1 {
    return this.step(resumeKnowledgeRunV1(this.current, at));
  }
  complete(result: KnowledgeRunStateV1 = {}, at: number): KnowledgeRunV1 {
    return this.step(completeKnowledgeRunV1(this.current, result, at));
  }
  fail(error: string, at: number): KnowledgeRunV1 {
    return this.step(failKnowledgeRunV1(this.current, error, at));
  }
  toolCall(
    event: { callId: string; tool: string; inputDigest: `sha256-${string}` },
    at: number
  ): KnowledgeRunV1 {
    return this.step(recordKnowledgeRunToolCallV1(this.current, event, at));
  }
  toolResult(
    event: {
      callId: string;
      outputDigest: `sha256-${string}`;
      status: 'ok' | 'error';
      errorCode?: string;
    },
    at: number
  ): KnowledgeRunV1 {
    return this.step(recordKnowledgeRunToolResultV1(this.current, event, at));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    rmSync(this.lockPath, { force: true });
  }

  /** `next` is what one of the functions above made from `current`. */
  private step(next: KnowledgeRunV1): KnowledgeRunV1 {
    this.assertOpen();
    return this.commit(ownKnowledgeRunStepV1(this.current, next));
  }

  private commit(run: KnowledgeRunV1): KnowledgeRunV1 {
    const bytes = serializeKnowledgeRunV1(run);
    // Reading the copy to return verifies the whole run before it is written.
    const copy = deserializeKnowledgeRunV1(bytes);
    writeFileDurablySync(this.filePath, bytes);
    this.current = run;
    return copy;
  }

  private persist(run: KnowledgeRunV1): void {
    writeFileDurablySync(this.filePath, serializeKnowledgeRunV1(run));
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('V5 durable run store is closed.');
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


const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF = typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER = typeof FinalizationRegistry === 'function' ? FinalizationRegistry.prototype.unregister : undefined;
const SENTINEL_TARGET = {};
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
  if (WEAK_REF_DEREF) { try { WEAK_REF_DEREF.call(value); return true; } catch { /* not WeakRef */ } }
  if (FINALIZATION_REGISTRY_UNREGISTER) { try { FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET); return true; } catch { /* not FinalizationRegistry */ } }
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

function hasOwn(obj: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;

function copyUint8ArrayViaSlots(value: Uint8Array): Uint8Array {
  const buffer = typedArrayBufferGetter
    ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
    : value.buffer;
  if (types.isArrayBuffer(buffer)) {
    arrayBufferSlice.call(buffer, 0, 0);
  } else if (!types.isSharedArrayBuffer(buffer)) {
    throw new Error('Malformed V5 durable run.');
  }
  const byteOffset = typedArrayByteOffsetGetter
    ? Number(typedArrayByteOffsetGetter.call(value))
    : value.byteOffset;
  const byteLength = typedArrayByteLengthGetter
    ? Number(typedArrayByteLengthGetter.call(value))
    : value.byteLength;
  const view = new Uint8Array(buffer, byteOffset, byteLength);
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
    try {
      return copyUint8ArrayViaSlots(value);
    } catch {
      throw new Error('Malformed V5 durable run.');
    }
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
      const copy: unknown[] = new Array(value.length);
      for (let i = 0; i < value.length; i += 1) {
        if (!hasOwn(value, i)) {
          throw new Error('Malformed V5 durable run.');
        }
        copy[i] = snapshotValue(value[i], depth + 1, active);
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
  return ownKnowledgeRunV1(
    deserializeKnowledgeRunV1(serializeKnowledgeRunV1(snapped))
  );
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
