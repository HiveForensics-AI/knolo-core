import { asU64 } from './varint.js';
import { checkBufferLimit, MAX_VQF_BUFFER_BYTES } from './byte_reader.js';

const VARINT_SCRATCH = new Uint8Array(10);

/** Bounded growable output; values and capacity are checked before mutation. */
export class VqfByteWriter {
  private bytes: Uint8Array;
  private cursor = 0;

  constructor(private readonly maxBytes = MAX_VQF_BUFFER_BYTES) {
    checkBufferLimit(maxBytes);
    this.bytes = new Uint8Array(Math.min(64, maxBytes));
  }

  get length(): number {
    return this.cursor;
  }

  private reserve(length: number): void {
    if (length > this.maxBytes - this.cursor) {
      throw new RangeError('VQF output exceeds the byte buffer limit.');
    }
    const required = this.cursor + length;
    if (required <= this.bytes.length) return;
    const next = new Uint8Array(
      Math.min(this.maxBytes, Math.max(required, this.bytes.length * 2))
    );
    next.set(this.bytes.subarray(0, this.cursor));
    this.bytes = next;
  }

  private checkInteger(value: number, maximum: number): void {
    if (!Number.isSafeInteger(value) || value < 0 || value > maximum) {
      throw new RangeError('Invalid VQF fixed-width unsigned integer.');
    }
  }

  writeByte(value: number): void {
    this.checkInteger(value, 0xff);
    this.reserve(1);
    this.bytes[this.cursor++] = value;
  }

  writeBytes(bytes: Uint8Array): void {
    this.reserve(bytes.length);
    this.bytes.set(bytes, this.cursor);
    this.cursor += bytes.length;
  }

  writeUint16LE(value: number): void {
    this.checkInteger(value, 0xffff);
    this.reserve(2);
    const out = this.bytes;
    const pos = this.cursor;
    out[pos] = value & 0xff;
    out[pos + 1] = (value >>> 8) & 0xff;
    this.cursor = pos + 2;
  }

  writeUint32LE(value: number): void {
    this.checkInteger(value, 0xffffffff);
    this.reserve(4);
    const out = this.bytes;
    const pos = this.cursor;
    out[pos] = value & 0xff;
    out[pos + 1] = (value >>> 8) & 0xff;
    out[pos + 2] = (value >>> 16) & 0xff;
    out[pos + 3] = (value >>> 24) & 0xff;
    this.cursor = pos + 4;
  }

  writeUint64LE(value: number | bigint): void {
    const integer = asU64(value);
    this.reserve(8);
    const out = this.bytes;
    const pos = this.cursor;
    const lo = Number(integer & 0xffffffffn);
    const hi = Number(integer >> 32n);
    out[pos] = lo & 0xff;
    out[pos + 1] = (lo >>> 8) & 0xff;
    out[pos + 2] = (lo >>> 16) & 0xff;
    out[pos + 3] = (lo >>> 24) & 0xff;
    out[pos + 4] = hi & 0xff;
    out[pos + 5] = (hi >>> 8) & 0xff;
    out[pos + 6] = (hi >>> 16) & 0xff;
    out[pos + 7] = (hi >>> 24) & 0xff;
    this.cursor = pos + 8;
  }

  writeUVarint(value: number | bigint): void {
    if (typeof value === 'number') {
      if (!Number.isSafeInteger(value) || value < 0 || Object.is(value, -0)) {
        throw new RangeError('VQF integer must be an unsigned safe integer.');
      }
      if (value < 0x80) {
        this.reserve(1);
        this.bytes[this.cursor++] = value;
        return;
      }
      if (value < 0x4000) {
        this.reserve(2);
        const pos = this.cursor;
        this.bytes[pos] = (value & 0x7f) | 0x80;
        this.bytes[pos + 1] = value >>> 7;
        this.cursor = pos + 2;
        return;
      }
      let remaining = value;
      let count = 0;
      do {
        const byte = remaining % 128;
        remaining = Math.floor(remaining / 128);
        VARINT_SCRATCH[count++] = remaining === 0 ? byte : byte | 0x80;
      } while (remaining !== 0);
      this.reserve(count);
      const out = this.bytes;
      const pos = this.cursor;
      for (let i = 0; i < count; i++) out[pos + i] = VARINT_SCRATCH[i];
      this.cursor = pos + count;
      return;
    }
    let remaining = asU64(value);
    let count = 0;
    do {
      const byte = Number(remaining & 0x7fn);
      remaining >>= 7n;
      VARINT_SCRATCH[count++] = remaining === 0n ? byte : byte | 0x80;
    } while (remaining !== 0n);
    this.reserve(count);
    const out = this.bytes;
    const pos = this.cursor;
    for (let i = 0; i < count; i++) out[pos + i] = VARINT_SCRATCH[i];
    this.cursor = pos + count;
  }

  /** Returns an independent snapshot; subsequent writes cannot change it. */
  finish(): Uint8Array {
    return this.bytes.slice(0, this.cursor);
  }
}
