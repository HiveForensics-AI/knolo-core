import { readUVarint, u64ToNumber } from './varint.js';

/** Existing V5 physical segment ceiling; this is not a logical decode budget. */
export const MAX_VQF_BUFFER_BYTES = 512 * 1024 * 1024;

const REFLECT_APPLY = Reflect.apply;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const UINT8_SET = Uint8Array.prototype.set;

function normalizeUint8Array(bytes: unknown): Uint8Array {
  if (
    !bytes ||
    typeof bytes !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    throw new TypeError('Expected a Uint8Array for VQF byte input.');
  }
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, bytes, []);
  } catch {
    throw new TypeError('Expected a Uint8Array for VQF byte input.');
  }
  if (tag !== 'Uint8Array') {
    throw new TypeError('Expected a Uint8Array for VQF byte input.');
  }
  try {
    const buffer = REFLECT_APPLY(
      TYPED_ARRAY_BUFFER,
      bytes,
      []
    ) as ArrayBufferLike;
    let isDetached = false;
    if (ARRAY_BUFFER_DETACHED) {
      try {
        isDetached = REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []) === true;
      } catch {
        // SharedArrayBuffer does not implement ArrayBuffer.prototype.detached.
      }
    }
    if (isDetached) {
      throw new Error('detached');
    }
    if (typeof TYPED_ARRAY_COPY_WITHIN === 'function') {
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, bytes, [0, 0, 0]);
    }
    const byteOffset = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_OFFSET,
      bytes,
      []
    ) as number;
    const byteLength = REFLECT_APPLY(
      TYPED_ARRAY_BYTE_LENGTH,
      bytes,
      []
    ) as number;
    return new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new TypeError('Detached or invalid Uint8Array for VQF byte input.');
  }
}

export function checkBufferLimit(maxBytes: number): void {
  if (
    typeof maxBytes !== 'number' ||
    !Number.isSafeInteger(maxBytes) ||
    Object.is(maxBytes, -0) ||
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
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      Object.is(length, -0) ||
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
    const result = new Uint8Array(length);
    REFLECT_APPLY(UINT8_SET, result, [
      new Uint8Array(
        this.bytes.buffer,
        this.bytes.byteOffset + this.cursor,
        length
      ),
    ]);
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
    if (
      typeof maximum !== 'number' ||
      !Number.isSafeInteger(maximum) ||
      Object.is(maximum, -0) ||
      maximum < 0
    ) {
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
