import { VqfByteReader } from './byte_reader.js';
import { VqfByteWriter } from './byte_writer.js';
import {
  checkOrdinal,
  compareBytes,
  tableLimits,
  varintSize,
  type VqfTableLimits,
} from './table_utils.js';

const HEX_BYTES = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, '0')
);

function hexNibble(code: number): number {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 97 && code <= 102) return code - 87;
  return -1;
}

function digestBytes(digest: string): Uint8Array {
  if (
    typeof digest !== 'string' ||
    digest.length !== 71 ||
    !digest.startsWith('sha256-')
  ) {
    throw new Error('Invalid canonical VQF SHA-256 digest.');
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    const hi = hexNibble(digest.charCodeAt(7 + i * 2));
    const lo = hexNibble(digest.charCodeAt(8 + i * 2));
    if (hi < 0 || lo < 0) {
      throw new Error('Invalid canonical VQF SHA-256 digest.');
    }
    out[i] = (hi << 4) | lo;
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
    options: VqfTableLimits = {}
  ): VqfDigestTable {
    const limits = tableLimits(options);
    const unique = new Map<string, Uint8Array>();
    let count = 0;
    for (const digest of digests) {
      if (++count > limits.maxEntries)
        throw new RangeError('VQF digest input exceeds the entry limit.');
      if (!unique.has(digest)) {
        const bytes = digestBytes(digest);
        const next = unique.size + 1;
        if (varintSize(next) + next * 32 > limits.maxBytes)
          throw new RangeError('VQF digest table exceeds the byte limit.');
        unique.set(digest, bytes);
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
    const limits = tableLimits(options);
    const reader = new VqfByteReader(bytes, limits.maxBytes);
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
    checkOrdinal(ordinal, this.count);
    const offset = ordinal * 32;
    const raw = this.raw;
    let hex = 'sha256-';
    for (let i = 0; i < 32; i++) {
      hex += HEX_BYTES[raw[offset + i]];
    }
    return hex;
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
