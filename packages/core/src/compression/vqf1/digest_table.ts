import { VqfByteReader } from './byte_reader.js';
import { VqfByteWriter } from './byte_writer.js';
import {
  checkOrdinal,
  compareBytes,
  tableLimits,
  varintSize,
  type VqfTableLimits,
} from './table_utils.js';

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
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
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const UINT8_SET = Uint8Array.prototype.set;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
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

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      // SharedArrayBuffer or non-ArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyIntrinsicUint8Array(value: unknown, maxBytes: number): Uint8Array {
  if (
    !value ||
    typeof value !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    throw new TypeError('VQF digest table bytes must be a Uint8Array.');
  }
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []);
  } catch {
    throw new TypeError('VQF digest table bytes must be a Uint8Array.');
  }
  if (tag !== 'Uint8Array') {
    throw new TypeError('VQF digest table bytes must be a Uint8Array.');
  }
  const buffer = REFLECT_APPLY(
    TYPED_ARRAY_BUFFER,
    value,
    []
  ) as ArrayBufferLike;
  if (isDetachedArrayBuffer(buffer)) {
    throw new TypeError('VQF digest table Uint8Array buffer is detached.');
  }
  const byteOffset = REFLECT_APPLY(
    TYPED_ARRAY_BYTE_OFFSET,
    value,
    []
  ) as number;
  const byteLength = REFLECT_APPLY(
    TYPED_ARRAY_BYTE_LENGTH,
    value,
    []
  ) as number;
  if (byteLength > maxBytes) {
    throw new RangeError('VQF buffer exceeds its byte limit.');
  }
  const view = new Uint8Array(buffer, byteOffset, byteLength);
  const out = new Uint8Array(byteLength);
  REFLECT_APPLY(UINT8_SET, out, [view]);
  return out;
}

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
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
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) return false;
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function parseDigestTableLimits(
  options: VqfTableLimits
): Required<VqfTableLimits> {
  if (!isPlainRecord(options)) {
    throw new TypeError('VQF digest table options must be a plain object.');
  }
  const maxEntries = REFLECT_APPLY(HAS_OWN, options, ['maxEntries'])
    ? options.maxEntries
    : undefined;
  const maxBytes = REFLECT_APPLY(HAS_OWN, options, ['maxBytes'])
    ? options.maxBytes
    : undefined;
  if (Object.is(maxEntries, -0)) {
    throw new RangeError('Invalid VQF table entry limit.');
  }
  if (Object.is(maxBytes, -0)) {
    throw new RangeError('Invalid VQF buffer byte limit.');
  }
  return tableLimits({
    maxEntries: maxEntries as number | undefined,
    maxBytes: maxBytes as number | undefined,
  });
}

function digestBytes(digest: string): Uint8Array {
  if (
    typeof digest !== 'string' ||
    digest.length !== 71 ||
    !/^sha256-[0-9a-f]{64}$/.test(digest)
  ) {
    throw new Error('Invalid canonical VQF SHA-256 digest.');
  }
  return Uint8Array.from({ length: 32 }, (_, i) =>
    Number.parseInt(digest.slice(7 + i * 2, 9 + i * 2), 16)
  );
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
    options: VqfTableLimits = {}
  ): VqfDigestTable {
    const limits = parseDigestTableLimits(options);
    if (
      !digests ||
      typeof digests === 'string' ||
      (typeof digests !== 'object' && typeof digests !== 'function')
    ) {
      throw new TypeError('VQF digest input must be an iterable of digests.');
    }
    let isArrayInput = false;
    try {
      isArrayInput = ARRAY_IS_ARRAY(digests);
    } catch {
      throw new TypeError('VQF digest input must be an iterable of digests.');
    }
    const unique = new Map<string, Uint8Array>();
    let count = 0;

    const addDigest = (digest: unknown): void => {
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

    if (isArrayInput) {
      const arr = digests as unknown[];
      const len = arr.length;
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0)
      ) {
        throw new TypeError('VQF digest input array has an invalid length.');
      }
      for (let i = 0; i < len; i++) {
        if (!REFLECT_APPLY(HAS_OWN, arr, [i])) {
          throw new TypeError('VQF digest input array must be dense.');
        }
        const item = arr[i];
        if (arr.length !== len) {
          throw new TypeError('VQF digest input array mutated during build.');
        }
        addDigest(item);
      }
    } else {
      const iteratorMethod = (digests as unknown as Record<symbol, unknown>)[
        Symbol.iterator
      ];
      if (typeof iteratorMethod !== 'function') {
        throw new TypeError('VQF digest input must be an iterable of digests.');
      }
      for (const digest of digests) {
        addDigest(digest);
      }
    }

    const values = [...unique.values()].sort(compareBytes);
    if (varintSize(values.length) + values.length * 32 > limits.maxBytes)
      throw new RangeError('VQF digest table exceeds the byte limit.');
    const raw = new Uint8Array(values.length * 32);
    values.forEach((value, i) => raw.set(value, i * 32));
    return new VqfDigestTable(raw);
  }

  static decode(
    bytes: Uint8Array,
    options: VqfTableLimits = {}
  ): VqfDigestTable {
    const limits = parseDigestTableLimits(options);
    const snapshot = copyIntrinsicUint8Array(bytes, limits.maxBytes);
    const reader = new VqfByteReader(snapshot, limits.maxBytes);
    const count = reader.readUVarintNumber(limits.maxEntries);
    if (count * 32 !== reader.remaining)
      throw new Error('Invalid VQF digest table length.');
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
    return `sha256-${Array.from(this.raw.subarray(ordinal * 32, (ordinal + 1) * 32), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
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
