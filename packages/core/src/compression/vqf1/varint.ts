/** Internal VQF-1 unsigned integer primitives; no container integration yet. */
export const MAX_U64 = (1n << 64n) - 1n;

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)?.get;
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

function isRealArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !arrayBufferByteLengthGetter) {
    return false;
  }
  try {
    arrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isRealSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    !sharedArrayBufferByteLengthGetter
  ) {
    return false;
  }
  try {
    sharedArrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (arrayBufferDetachedGetter) {
    return Boolean(arrayBufferDetachedGetter.call(buffer));
  }
  try {
    arrayBufferSlice.call(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function extractUint8View(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return null;
  }
  try {
    if (typedArrayTagGetter?.call(value) !== 'Uint8Array') return null;
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return null;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(value))
      : (value as Uint8Array).byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(value))
      : (value as Uint8Array).byteLength;
    return new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    return null;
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
  if (!Array.isArray(output)) {
    throw new TypeError('VQF varint output must be an array.');
  }
  let remaining = asU64(value);
  do {
    const byte = Number(remaining & 0x7fn);
    remaining >>= 7n;
    output.push(remaining === 0n ? byte : byte | 0x80);
  } while (remaining !== 0n);
}

/** Reads at most ten bytes and rejects overflow and alternate representations. */
export function readUVarint(
  bytes: Uint8Array,
  offset: number
): { value: bigint; nextOffset: number } {
  const view = extractUint8View(bytes);
  if (!view) {
    throw new TypeError('VQF varint buffer must be a Uint8Array.');
  }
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
