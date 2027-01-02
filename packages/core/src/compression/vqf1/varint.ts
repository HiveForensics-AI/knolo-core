/** Internal VQF-1 unsigned integer primitives; no container integration yet. */
export const MAX_U64 = (1n << 64n) - 1n;

const REFLECT_APPLY = Reflect.apply;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_PUSH = Array.prototype.push;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_IS_EXTENSIBLE = Object.isExtensible;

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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin;
const ARRAY_BUFFER_DETACHED = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'detached'
)?.get;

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

function asIntrinsicUint8View(value: unknown): Uint8Array {
  if (
    !value ||
    typeof value !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    throw new TypeError('VQF varint buffer must be a Uint8Array.');
  }
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []);
  } catch {
    throw new TypeError('VQF varint buffer must be a Uint8Array.');
  }
  if (tag !== 'Uint8Array') {
    throw new TypeError('VQF varint buffer must be a Uint8Array.');
  }
  let buffer: ArrayBufferLike;
  try {
    buffer = REFLECT_APPLY(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike;
  } catch {
    throw new TypeError('VQF varint buffer must be a Uint8Array.');
  }
  if (isDetachedArrayBuffer(buffer)) {
    throw new TypeError('VQF varint Uint8Array buffer is detached.');
  }
  if (typeof TYPED_ARRAY_COPY_WITHIN === 'function') {
    try {
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    } catch {
      throw new TypeError(
        'VQF varint Uint8Array buffer is detached or out of bounds.'
      );
    }
  }
  try {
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
    return new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new TypeError(
      'VQF varint Uint8Array buffer is detached or out of bounds.'
    );
  }
}

function isUnsignedSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

export function asU64(value: number | bigint): bigint {
  if (typeof value === 'number') {
    if (!isUnsignedSafeInteger(value)) {
      throw new RangeError('VQF integer must be an unsigned safe integer.');
    }
    value = BigInt(value);
  }
  if (typeof value !== 'bigint' || value < 0n || value > MAX_U64) {
    throw new RangeError('VQF integer exceeds the unsigned 64-bit range.');
  }
  return value;
}

/** Appends a shortest-form unsigned LEB128; invalid values leave output intact. */
export function writeUVarint(value: number | bigint, output: number[]): void {
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(output);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new TypeError('VQF varint output must be an array.');
  }
  let extensible = false;
  let lengthDesc: PropertyDescriptor | undefined;
  try {
    extensible = OBJ_IS_EXTENSIBLE(output);
    lengthDesc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(output, 'length');
  } catch {
    throw new TypeError(
      'VQF varint output array must be writable and extensible.'
    );
  }
  if (!extensible || !lengthDesc || !lengthDesc.writable) {
    throw new TypeError(
      'VQF varint output array must be writable and extensible.'
    );
  }
  const origLen = lengthDesc.value;
  if (!isUnsignedSafeInteger(origLen)) {
    throw new TypeError('VQF varint output array has an invalid length.');
  }
  let remaining = asU64(value);
  const encoded: number[] = [];
  do {
    const byte = Number(remaining & 0x7fn);
    remaining >>= 7n;
    encoded.push(remaining === 0n ? byte : byte | 0x80);
  } while (remaining !== 0n);
  try {
    REFLECT_APPLY(ARRAY_PUSH, output, encoded);
  } catch (error) {
    try {
      output.length = origLen;
    } catch {
      // Best-effort rollback if the target array proxy refuses truncation.
    }
    throw error;
  }
}

/** Reads at most ten bytes and rejects overflow and alternate representations. */
export function readUVarint(
  bytes: Uint8Array,
  offset: number
): { value: bigint; nextOffset: number } {
  const view = asIntrinsicUint8View(bytes);
  if (!isUnsignedSafeInteger(offset) || offset > view.length) {
    throw new RangeError('Invalid VQF varint offset.');
  }
  let value = 0n;
  for (let i = 0; i < 10; i++) {
    if (offset + i >= view.length) throw new Error('Truncated VQF varint.');
    const byte = view[offset + i];
    if (i === 9 && byte > 1) {
      throw new RangeError('VQF varint exceeds the unsigned 64-bit range.');
    }
    value |= BigInt(byte & 0x7f) << BigInt(7 * i);
    if ((byte & 0x80) === 0) {
      if (i > 0 && byte === 0) throw new Error('Non-canonical VQF varint.');
      return { value, nextOffset: offset + i + 1 };
    }
  }
  // The tenth-byte check above rejects every continuing ten-byte encoding.
  throw new RangeError('VQF varint exceeds the unsigned 64-bit range.');
}

export function u64ToNumber(
  value: bigint,
  maximum = Number.MAX_SAFE_INTEGER
): number {
  if (typeof value !== 'bigint') {
    throw new RangeError('VQF integer must be a bigint.');
  }
  if (!isUnsignedSafeInteger(maximum)) {
    throw new RangeError('Invalid VQF numeric bound.');
  }
  if (value < 0n || value > BigInt(maximum)) {
    throw new RangeError('VQF integer exceeds the numeric bound.');
  }
  return Number(value);
}
