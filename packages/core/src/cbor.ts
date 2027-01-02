import { sha256Hex } from './utils/sha256.js';
import { getTextEncoder } from './utils/utf8.js';

const SHA256_PREFIX = 'sha256-';
const DIGEST_PATTERN = /^sha256-[0-9a-f]{64}$/;
const CBOR_UTF8_DECODER = new TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
});
export const V5_MAX_CBOR_DEPTH = 32;

export type Digest = string;

type CborPrimitive = null | boolean | number | bigint | string | Uint8Array;
export type CborValue =
  CborPrimitive | CborValue[] | { [key: string]: CborValue };

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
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

function isUint8ArrayValue(value: unknown): boolean {
  if (!ArrayBuffer.isView(value)) return false;
  if (!TYPED_ARRAY_TAG) return value instanceof Uint8Array;
  try {
    return TYPED_ARRAY_TAG.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function toUint8ArrayView(value: unknown, label: string): Uint8Array {
  if (!isUint8ArrayValue(value)) {
    throw new TypeError(`${label} must be a Uint8Array.`);
  }
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (TYPED_ARRAY_BYTE_OFFSET.call(value) as number)
      : (value as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (TYPED_ARRAY_BYTE_LENGTH.call(value) as number)
      : (value as Uint8Array).byteLength;
    return new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new TypeError(`${label} must be a non-detached Uint8Array.`);
  }
}

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 >= value.length) return true;
      const next = value.charCodeAt(i + 1);
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

function isPlainCborObject(value: unknown): value is Record<string, CborValue> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    isUint8ArrayValue(value)
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function canonicalCbor(value: CborValue): Uint8Array {
  const out: number[] = [];
  encodeCbor(value, out, 1, new Set<object>());
  return Uint8Array.from(out);
}

export function digestDomain(domain: string, payload: Uint8Array): Digest {
  if (
    typeof domain !== 'string' ||
    domain.trim().length === 0 ||
    domain.includes('\0') ||
    hasLoneSurrogate(domain)
  ) {
    throw new TypeError(
      'V5 digest domain must be a non-empty string without NUL or lone surrogates.'
    );
  }
  const view = toUint8ArrayView(payload, 'V5 digest payload');
  return `${SHA256_PREFIX}${sha256Hex(concat(getTextEncoder().encode(`knolo:${domain}:v1\0`), view))}`;
}

// String() throws for a null-prototype object; keep the intended error.
function describeValue(value: unknown): string {
  try {
    return String(value);
  } catch {
    return '[unprintable]';
  }
}

export function digestBytes(digest: Digest): Uint8Array {
  if (typeof digest !== 'string' || !DIGEST_PATTERN.test(digest)) {
    throw new Error(`Invalid digest: ${describeValue(digest)}`);
  }
  const hex = digest.slice(SHA256_PREFIX.length);
  const out = new Uint8Array(32);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function isCborContainer(value: CborValue): boolean {
  return Array.isArray(value) || isPlainCborObject(value);
}

function encodeCbor(
  value: CborValue,
  out: number[],
  depth = 1,
  active: Set<object> = new Set<object>()
): void {
  if (isCborContainer(value) && depth > V5_MAX_CBOR_DEPTH) {
    throw new Error('V5 CBOR nesting exceeds the limit.');
  }
  if (value === null) {
    out.push(0xf6);
    return;
  }
  if (typeof value === 'boolean') {
    out.push(value ? 0xf5 : 0xf4);
    return;
  }
  if (typeof value === 'string') {
    if (hasLoneSurrogate(value)) {
      throw new Error('V5 CBOR strings must not contain lone surrogates.');
    }
    const bytes = getTextEncoder().encode(value);
    encodeLength(3, bytes.length, out);
    appendBytes(out, bytes);
    return;
  }
  if (isUint8ArrayValue(value)) {
    const view = toUint8ArrayView(value, 'V5 CBOR byte string');
    encodeLength(2, view.length, out);
    appendBytes(out, view);
    return;
  }
  if (typeof value === 'number' || typeof value === 'bigint') {
    if (
      typeof value === 'number' &&
      (!Number.isSafeInteger(value) || Object.is(value, -0))
    )
      throw new Error('V5 CBOR numbers must be safe integers.');
    const n = typeof value === 'number' ? BigInt(value) : value;
    if (n >= 0n) encodeLength(0, n, out);
    else encodeLength(1, -1n - n, out);
    return;
  }
  if (Array.isArray(value)) {
    if (active.has(value)) {
      throw new Error('Circular reference in V5 CBOR value.');
    }
    active.add(value);
    try {
      const len = value.length;
      const items: CborValue[] = new Array(len);
      for (let i = 0; i < len; i++) {
        if (!Object.prototype.hasOwnProperty.call(value, i)) {
          throw new Error('Sparse arrays are not supported in V5 CBOR.');
        }
        items[i] = value[i];
      }
      encodeLength(4, len, out);
      for (let i = 0; i < len; i++) {
        encodeCbor(items[i], out, depth + 1, active);
      }
    } finally {
      active.delete(value);
    }
    return;
  }
  if (!isPlainCborObject(value)) {
    throw new Error('Unsupported V5 CBOR value.');
  }
  if (active.has(value)) {
    throw new Error('Circular reference in V5 CBOR value.');
  }
  active.add(value);
  try {
    const keys = Object.keys(value);
    const entries: Array<[string, CborValue]> = [];
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      entries.push([key, value[key]]);
    }
    entries.sort(([a], [b]) => compareUtf8(a, b));
    encodeLength(5, entries.length, out);
    for (const [key, item] of entries) {
      encodeCbor(key, out, depth + 1, active);
      encodeCbor(item, out, depth + 1, active);
    }
  } finally {
    active.delete(value);
  }
}

// Spreading into push() passes one argument per byte and overflows the call
// stack for large payloads.
function appendBytes(out: number[], bytes: Uint8Array): void {
  for (let i = 0; i < bytes.length; i++) out.push(bytes[i]);
}

function encodeLength(
  major: number,
  length: number | bigint,
  out: number[]
): void {
  const n = BigInt(length);
  if (n < 0n || n > 0xffffffffffffffffn) {
    throw new Error('V5 CBOR integer exceeds 64-bit range.');
  }
  if (n < 24n) {
    out.push((major << 5) | Number(n));
  } else if (n <= 0xffn) {
    out.push((major << 5) | 24, Number(n));
  } else if (n <= 0xffffn) {
    out.push((major << 5) | 25, Number(n >> 8n), Number(n & 0xffn));
  } else if (n <= 0xffffffffn) {
    out.push(
      (major << 5) | 26,
      Number((n >> 24n) & 0xffn),
      Number((n >> 16n) & 0xffn),
      Number((n >> 8n) & 0xffn),
      Number(n & 0xffn)
    );
  } else {
    out.push((major << 5) | 27);
    for (let shift = 56n; shift >= 0n; shift -= 8n)
      out.push(Number((n >> shift) & 0xffn));
  }
}
export function compareUtf8(a: string, b: string): number {
  const aa = getTextEncoder().encode(a),
    bb = getTextEncoder().encode(b);
  for (let i = 0; i < Math.min(aa.length, bb.length); i++)
    if (aa[i] !== bb[i]) return aa[i] - bb[i];
  return aa.length - bb.length;
}

export function decodeCanonicalCbor(bytes: Uint8Array): CborValue {
  const view = toUint8ArrayView(bytes, 'V5 CBOR payload');
  const snapshot = new Uint8Array(view.byteLength);
  snapshot.set(view);
  const reader = new CborReader(snapshot);
  const value = reader.read();
  if (!reader.done) throw new Error('Trailing bytes in V5 CBOR payload.');
  return value;
}
export function decodeCbor(bytes: Uint8Array): CborValue {
  return decodeCanonicalCbor(bytes);
}

function compareByteSlices(a: Uint8Array, b: Uint8Array): number {
  const len = a.length < b.length ? a.length : b.length;
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

class CborReader {
  private offset = 0;
  constructor(private readonly bytes: Uint8Array) {}
  get done(): boolean {
    return this.offset === this.bytes.length;
  }
  read(depth = 1): CborValue {
    const initial = this.readByte();
    const major = initial >> 5;
    const ai = initial & 31;
    if ((major === 4 || major === 5) && depth > V5_MAX_CBOR_DEPTH) {
      throw new Error('V5 CBOR nesting exceeds the limit.');
    }
    if (major === 0) return this.readLength(ai);
    if (major === 1) return -1n - this.readLength(ai);
    if (major === 2) return this.readBytes(this.readLength(ai));
    if (major === 3) {
      const textBytes = this.readBytesView(this.readLength(ai));
      try {
        return CBOR_UTF8_DECODER.decode(textBytes);
      } catch {
        throw new Error('Invalid UTF-8 in V5 CBOR text string.');
      }
    }
    if (major === 4) {
      const length = this.readCollectionLength(ai, 1);
      const out: CborValue[] = [];
      for (let i = 0; i < length; i++) out.push(this.read(depth + 1));
      return out;
    }
    if (major === 5) {
      const length = this.readCollectionLength(ai, 2);
      const out: Record<string, CborValue> = {};
      let prevKeyBytes: Uint8Array | undefined;
      for (let i = 0; i < length; i++) {
        const keyInitial = this.peekByte();
        if (keyInitial >> 5 !== 3) {
          this.read(depth + 1);
          throw new Error('V5 CBOR map key must be text.');
        }
        this.offset++;
        const keyBytes = this.readBytesView(this.readLength(keyInitial & 31));
        let key: string;
        try {
          key = CBOR_UTF8_DECODER.decode(keyBytes);
        } catch {
          throw new Error('Invalid UTF-8 in V5 CBOR text string.');
        }
        if (Object.prototype.hasOwnProperty.call(out, key))
          throw new Error('Duplicate V5 CBOR map key.');
        if (
          prevKeyBytes !== undefined &&
          compareByteSlices(prevKeyBytes, keyBytes) > 0
        ) {
          throw new Error('Non-canonical V5 CBOR payload.');
        }
        prevKeyBytes = keyBytes;
        Object.defineProperty(out, key, {
          value: this.read(depth + 1),
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return out;
    }
    if (major === 7 && ai === 20) return false;
    if (major === 7 && ai === 21) return true;
    if (major === 7 && ai === 22) return null;
    throw new Error('Unsupported V5 CBOR value.');
  }
  private readCollectionLength(
    ai: number,
    minimumBytesPerEntry: number
  ): number {
    const length = this.readLength(ai);
    if (
      length >
      BigInt(
        Math.floor((this.bytes.length - this.offset) / minimumBytesPerEntry)
      )
    )
      throw new Error('Truncated V5 CBOR collection.');
    return Number(length);
  }
  private peekByte(): number {
    if (this.offset >= this.bytes.length)
      throw new Error('Truncated V5 CBOR value.');
    return this.bytes[this.offset];
  }
  private readByte(): number {
    if (this.offset >= this.bytes.length)
      throw new Error('Truncated V5 CBOR value.');
    return this.bytes[this.offset++];
  }
  private readLength(ai: number): bigint {
    if (ai < 24) return BigInt(ai);
    if (ai === 24) {
      const value = this.readByte();
      if (value < 24) throw new Error('Non-canonical V5 CBOR payload.');
      return BigInt(value);
    }
    if (ai === 25) {
      const value = this.readByte() * 256 + this.readByte();
      if (value <= 0xff) throw new Error('Non-canonical V5 CBOR payload.');
      return BigInt(value);
    }
    if (ai === 26) {
      const value =
        this.readByte() * 0x1000000 +
        this.readByte() * 0x10000 +
        this.readByte() * 0x100 +
        this.readByte();
      if (value <= 0xffff) throw new Error('Non-canonical V5 CBOR payload.');
      return BigInt(value);
    }
    if (ai === 27) {
      let value = 0n;
      for (let i = 0; i < 8; i++)
        value = (value << 8n) | BigInt(this.readByte());
      if (value <= 0xffffffffn)
        throw new Error('Non-canonical V5 CBOR payload.');
      return value;
    }
    throw new Error('Indefinite-length V5 CBOR is not allowed.');
  }
  private readBytesView(length: bigint): Uint8Array {
    if (length > BigInt(this.bytes.length - this.offset))
      throw new Error('Truncated V5 CBOR byte string.');
    const n = Number(length);
    const out = this.bytes.subarray(this.offset, this.offset + n);
    this.offset += n;
    return out;
  }
  private readBytes(length: bigint): Uint8Array {
    if (length > BigInt(this.bytes.length - this.offset))
      throw new Error('Truncated V5 CBOR byte string.');
    const n = Number(length);
    const out = this.bytes.slice(this.offset, this.offset + n);
    this.offset += n;
    return out;
  }
}

export function bytesToDigest(bytes: Uint8Array): Digest {
  let view: Uint8Array;
  try {
    view = toUint8ArrayView(bytes, 'Digest bytes');
  } catch {
    throw new Error('Digest bytes must be a 32-byte Uint8Array.');
  }
  if (view.length !== 32) {
    throw new Error('Digest bytes must be a 32-byte Uint8Array.');
  }
  return `${SHA256_PREFIX}${Array.from(view, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}
