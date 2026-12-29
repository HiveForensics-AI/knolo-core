import { VqfByteReader, checkBufferLimit } from './byte_reader.js';
import { VqfByteWriter } from './byte_writer.js';
import {
  checkOrdinal,
  compareBytes,
  tableLimits,
  varintSize,
  type VqfTableLimits,
} from './table_utils.js';

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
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
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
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
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_PROBE: object = {};

function hasOwn(target: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(OBJ_HAS_OWN, target, [key]) as boolean;
}

function hasBuiltinBrand(value: object): boolean {
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    // not a Date
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    // not a Map
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    // not a Set
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not a WeakSet
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      // not a RegExp
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      // not an ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) {
        return true;
      }
    } catch {
      // not a TypedArray
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      // not a DataView
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    BIGINT_VALUE_OF,
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      // not this boxed primitive
    }
  }
  const weak = globalThis as unknown as {
    WeakRef?: { prototype: { deref: () => unknown } };
    FinalizationRegistry?: {
      prototype: { unregister: (token: object) => boolean };
    };
  };
  try {
    weak.WeakRef!.prototype.deref.call(value);
    return true;
  } catch {
    // not a WeakRef
  }
  try {
    weak.FinalizationRegistry!.prototype.unregister.call(value, {});
    return true;
  } catch {
    // not a FinalizationRegistry
  }
  if (value instanceof Error) return true;
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) return false;
      if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
        return false;
      }
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      // SharedArrayBuffer or cross-realm buffer without detached getter
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
      return false;
    } catch {
      // not a SharedArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function snapshotTableLimits(options: unknown): Required<VqfTableLimits> {
  if (options === undefined) {
    return tableLimits(Object.create(null) as VqfTableLimits);
  }
  if (!isPlainObject(options)) {
    throw new TypeError('Invalid VQF digest table options.');
  }
  let keys: string[];
  try {
    keys = OBJ_KEYS(options);
  } catch {
    throw new TypeError('Invalid VQF digest table options.');
  }
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (key !== 'maxEntries' && key !== 'maxBytes') {
      throw new TypeError(`Unknown VQF digest table option: ${key}.`);
    }
  }
  const rawMaxEntries = hasOwn(options, 'maxEntries')
    ? options.maxEntries
    : undefined;
  const rawMaxBytes = hasOwn(options, 'maxBytes')
    ? options.maxBytes
    : undefined;
  if (Object.is(rawMaxEntries, -0)) {
    throw new RangeError('Invalid VQF table entry limit.');
  }
  if (Object.is(rawMaxBytes, -0)) {
    throw new RangeError('Invalid VQF byte buffer limit.');
  }
  if (rawMaxEntries !== undefined && typeof rawMaxEntries !== 'number') {
    throw new RangeError('Invalid VQF table entry limit.');
  }
  if (rawMaxBytes !== undefined && typeof rawMaxBytes !== 'number') {
    throw new RangeError('Invalid VQF byte buffer limit.');
  }
  const clean = Object.create(null) as VqfTableLimits;
  if (rawMaxEntries !== undefined) clean.maxEntries = rawMaxEntries;
  if (rawMaxBytes !== undefined) clean.maxBytes = rawMaxBytes;
  return tableLimits(clean);
}

function snapshotUint8ArrayBounded(
  value: unknown,
  maxBytes: number
): Uint8Array {
  checkBufferLimit(maxBytes);
  if (
    typeof value !== 'object' ||
    value === null ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    throw new TypeError('Expected VQF digest table Uint8Array.');
  }
  let tag: unknown;
  let buffer: ArrayBufferLike;
  let byteOffset: number;
  let byteLength: number;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []);
    if (tag !== 'Uint8Array') {
      throw new TypeError('Expected VQF digest table Uint8Array.');
    }
    buffer = REFLECT_APPLY(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike;
    if (isDetachedArrayBuffer(buffer)) {
      throw new TypeError('VQF digest table buffer is detached.');
    }
    byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, value, []) as number;
    byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, value, []) as number;
  } catch (error) {
    if (error instanceof TypeError) throw error;
    throw new TypeError('Expected VQF digest table Uint8Array.');
  }
  if (byteLength > maxBytes) {
    throw new RangeError('VQF input exceeds the byte buffer limit.');
  }
  const view = new Uint8Array(buffer, byteOffset, byteLength);
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

function digestBytes(digest: string): Uint8Array {
  if (
    typeof digest !== 'string' ||
    digest.length !== 71 ||
    !/^sha256-[0-9a-f]{64}$/.test(digest)
  ) {
    throw new Error('Invalid canonical VQF SHA-256 digest.');
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = Number.parseInt(digest.slice(7 + i * 2, 9 + i * 2), 16);
  }
  return out;
}

export class VqfDigestTable {
  private constructor(private readonly raw: Uint8Array) {}

  get count(): number {
    return this.raw.length / 32;
  }
  get digests(): Uint8Array {
    return this.raw.slice();
  }

  static build(
    digests: Iterable<string>,
    options?: VqfTableLimits
  ): VqfDigestTable {
    const limits = snapshotTableLimits(options);
    if (
      typeof digests !== 'object' ||
      digests === null ||
      typeof (digests as Iterable<unknown>)[Symbol.iterator] !== 'function'
    ) {
      throw new TypeError('Expected VQF digest iterable.');
    }
    const unique = new Map<string, Uint8Array>();
    let count = 0;
    const consume = (digest: unknown): void => {
      if (++count > limits.maxEntries) {
        throw new RangeError('VQF digest input exceeds the entry limit.');
      }
      const bytes = digestBytes(digest as string);
      if (!unique.has(digest as string)) {
        const next = unique.size + 1;
        if (varintSize(next) + next * 32 > limits.maxBytes) {
          throw new RangeError('VQF digest table exceeds the byte limit.');
        }
        unique.set(digest as string, bytes);
      }
    };
    if (ARRAY_IS_ARRAY(digests)) {
      const length = digests.length;
      for (let i = 0; i < length; i++) {
        if (!hasOwn(digests, i)) {
          throw new Error('VQF digest array must not contain sparse holes.');
        }
        consume(digests[i]);
      }
    } else {
      const iteratorMethod = (digests as Iterable<unknown>)[Symbol.iterator];
      const iterator = REFLECT_APPLY(
        iteratorMethod,
        digests,
        []
      ) as Iterator<unknown>;
      if (
        !iterator ||
        typeof iterator !== 'object' ||
        typeof iterator.next !== 'function'
      ) {
        throw new TypeError('Expected VQF digest iterable.');
      }
      while (true) {
        const step = iterator.next();
        if (!step || typeof step !== 'object') {
          throw new TypeError('Invalid VQF digest iterator result.');
        }
        if (step.done) break;
        consume(step.value);
      }
    }
    const values = [...unique.values()].sort(compareBytes);
    if (varintSize(values.length) + values.length * 32 > limits.maxBytes) {
      throw new RangeError('VQF digest table exceeds the byte limit.');
    }
    const raw = new Uint8Array(values.length * 32);
    for (let i = 0; i < values.length; i++) {
      raw.set(values[i], i * 32);
    }
    return new VqfDigestTable(raw);
  }

  static decode(bytes: Uint8Array, options?: VqfTableLimits): VqfDigestTable {
    const limits = snapshotTableLimits(options);
    const snapshot = snapshotUint8ArrayBounded(bytes, limits.maxBytes);
    const reader = new VqfByteReader(snapshot, limits.maxBytes);
    const count = reader.readUVarintNumber(limits.maxEntries);
    if (count * 32 !== reader.remaining) {
      throw new Error('Invalid VQF digest table length.');
    }
    const raw = reader.readBytes(count * 32);
    for (let i = 1; i < count; i++) {
      if (
        compareBytes(
          raw.subarray((i - 1) * 32, i * 32),
          raw.subarray(i * 32, (i + 1) * 32)
        ) >= 0
      ) {
        throw new Error('VQF digest table is not strictly sorted.');
      }
    }
    reader.assertFinished();
    return new VqfDigestTable(raw);
  }

  encode(): Uint8Array {
    const writer = new VqfByteWriter(varintSize(this.count) + this.raw.length);
    writer.writeUVarint(this.count);
    writer.writeBytes(this.raw);
    return writer.finish();
  }

  digestAt(ordinal: number): string {
    if (Object.is(ordinal, -0)) {
      throw new RangeError('Invalid VQF table ordinal.');
    }
    checkOrdinal(ordinal, this.count);
    const slice = this.raw.subarray(ordinal * 32, (ordinal + 1) * 32);
    let hex = '';
    for (let i = 0; i < 32; i++) {
      hex += slice[i].toString(16).padStart(2, '0');
    }
    return `sha256-${hex}`;
  }

  ordinalOf(digest: string): number {
    const bytes = digestBytes(digest);
    let low = 0,
      high = this.count;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      const order = compareBytes(
        this.raw.subarray(mid * 32, (mid + 1) * 32),
        bytes
      );
      if (order === 0) return mid;
      if (order < 0) low = mid + 1;
      else high = mid;
    }
    throw new Error('Digest is absent from VQF table.');
  }
}
