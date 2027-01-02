import { readUVarint, u64ToNumber } from './varint.js';

/** Existing V5 physical segment ceiling; this is not a logical decode budget. */
export const MAX_VQF_BUFFER_BYTES = 512 * 1024 * 1024;

export function checkBufferLimit(maxBytes: number): void {
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 0 ||
    maxBytes > MAX_VQF_BUFFER_BYTES
  ) {
    throw new RangeError('Invalid VQF byte buffer limit.');
  }
}

function checkNumericBound(maximum: number): void {
  if (!Number.isSafeInteger(maximum) || maximum < 0 || Object.is(maximum, -0)) {
    throw new RangeError('Invalid VQF numeric bound.');
  }
}

/**
 * Bounded sequential reader. Input is borrowed and must remain unchanged while
 * reading. Returned byte ranges are copies. Failed reads never move the cursor.
 */
export class VqfByteReader {
  private cursor = 0;
  private readonly view: DataView;

  constructor(
    private readonly bytes: Uint8Array,
    maxBytes = MAX_VQF_BUFFER_BYTES
  ) {
    checkBufferLimit(maxBytes);
    if (bytes.length > maxBytes) {
      throw new RangeError('VQF input exceeds the byte buffer limit.');
    }
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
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
    const result = new Uint8Array(length);
    result.set(this.bytes.subarray(this.cursor, this.cursor + length));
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
    const bytes = this.bytes;
    const start = this.cursor;
    if (start >= bytes.length) throw new Error('Truncated VQF varint.');
    const first = bytes[start];
    if (first < 0x80) {
      checkNumericBound(maximum);
      if (first > maximum) {
        throw new RangeError('VQF integer exceeds the numeric bound.');
      }
      this.cursor = start + 1;
      return first;
    }
    let value = first & 0x7f;
    let multiplier = 128;
    for (let i = 1; i < 7; i++) {
      const index = start + i;
      if (index >= bytes.length) throw new Error('Truncated VQF varint.');
      const byte = bytes[index];
      value += (byte & 0x7f) * multiplier;
      if (byte < 0x80) {
        if (byte === 0) throw new Error('Non-canonical VQF varint.');
        checkNumericBound(maximum);
        if (value > maximum) {
          throw new RangeError('VQF integer exceeds the numeric bound.');
        }
        this.cursor = index + 1;
        return value;
      }
      multiplier *= 128;
    }
    const result = readUVarint(bytes, start);
    const parsed = u64ToNumber(result.value, maximum);
    this.cursor = result.nextOffset;
    return parsed;
  }

  assertFinished(): void {
    if (this.remaining !== 0) throw new Error('Trailing VQF bytes.');
  }
}
