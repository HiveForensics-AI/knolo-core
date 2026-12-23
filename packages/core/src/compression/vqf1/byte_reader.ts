import { readUVarint, u64ToNumber } from './varint.js';

/** Existing V5 physical segment ceiling; this is not a logical decode budget. */
export const MAX_VQF_BUFFER_BYTES = 512 * 1024 * 1024;

const typedArrayToStringTag = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const typedArrayByteLength = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength'
)?.get;
const typedArrayByteOffset = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteOffset'
)?.get;
const typedArrayBuffer = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'buffer'
)?.get;
const arrayBufferByteLength = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetached = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const sharedArrayBufferByteLength =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function normalizeUint8Array(bytes: unknown): Uint8Array {
  if (!bytes || typeof bytes !== 'object' || !typedArrayToStringTag) {
    throw new TypeError('Expected a Uint8Array for VQF byte input.');
  }
  let tag: unknown;
  try {
    tag = typedArrayToStringTag.call(bytes);
  } catch {
    throw new TypeError('Expected a Uint8Array for VQF byte input.');
  }
  if (tag !== 'Uint8Array') {
    throw new TypeError('Expected a Uint8Array for VQF byte input.');
  }
  try {
    const byteLength = typedArrayByteLength!.call(bytes) as number;
    const byteOffset = typedArrayByteOffset!.call(bytes) as number;
    const buffer = typedArrayBuffer!.call(bytes) as ArrayBufferLike;
    const isShared =
      typeof SharedArrayBuffer === 'function' &&
      buffer instanceof SharedArrayBuffer;
    if (!isShared && arrayBufferDetached?.call(buffer) === true) {
      throw new Error('detached');
    }
    const backingLength = isShared
      ? (sharedArrayBufferByteLength!.call(buffer) as number)
      : (arrayBufferByteLength!.call(buffer) as number);
    if (byteOffset + byteLength > backingLength) {
      throw new Error('detached');
    }
    return new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new TypeError('Detached or invalid Uint8Array for VQF byte input.');
  }
}

export function checkBufferLimit(maxBytes: number): void {
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 0 ||
    maxBytes > MAX_VQF_BUFFER_BYTES
  ) {
    throw new RangeError('Invalid VQF byte buffer limit.');
  }
}

/**
 * Bounded sequential reader. Input is borrowed and must remain unchanged while
 * reading. Returned byte ranges are copies. Failed reads never move the cursor.
 */
export class VqfByteReader {
  private cursor = 0;
  private readonly bytes: Uint8Array;
  private readonly view: DataView;

  constructor(bytes: Uint8Array, maxBytes = MAX_VQF_BUFFER_BYTES) {
    checkBufferLimit(maxBytes);
    const normalized = normalizeUint8Array(bytes);
    if (normalized.length > maxBytes) {
      throw new RangeError('VQF input exceeds the byte buffer limit.');
    }
    this.bytes = normalized;
    this.view = new DataView(
      normalized.buffer,
      normalized.byteOffset,
      normalized.byteLength
    );
  }

  get offset(): number {
    return this.cursor;
  }

  get remaining(): number {
    return this.bytes.length - this.cursor;
  }

  private require(length: number): void {
    if (
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > this.remaining
    ) {
      throw new RangeError('Invalid or truncated VQF byte range.');
    }
  }

  readByte(): number {
    this.require(1);
    return this.bytes[this.cursor++];
  }

  readBytes(length: number): Uint8Array {
    this.require(length);
    const result = Uint8Array.from(
      this.bytes.subarray(this.cursor, this.cursor + length)
    );
    this.cursor += length;
    return result;
  }

  readUint16LE(): number {
    this.require(2);
    const value = this.view.getUint16(this.cursor, true);
    this.cursor += 2;
    return value;
  }

  readUint32LE(): number {
    this.require(4);
    const value = this.view.getUint32(this.cursor, true);
    this.cursor += 4;
    return value;
  }

  readUint64LE(): bigint {
    this.require(8);
    const value = this.view.getBigUint64(this.cursor, true);
    this.cursor += 8;
    return value;
  }

  readUVarint(): bigint {
    const result = readUVarint(this.bytes, this.cursor);
    this.cursor = result.nextOffset;
    return result.value;
  }

  readUVarintNumber(maximum = Number.MAX_SAFE_INTEGER): number {
    if (!Number.isSafeInteger(maximum) || maximum < 0) {
      throw new RangeError('Invalid VQF varint maximum.');
    }
    const result = readUVarint(this.bytes, this.cursor);
    const value = u64ToNumber(result.value, maximum);
    this.cursor = result.nextOffset;
    return value;
  }

  assertFinished(): void {
    if (this.remaining !== 0) throw new Error('Trailing VQF bytes.');
  }
}
