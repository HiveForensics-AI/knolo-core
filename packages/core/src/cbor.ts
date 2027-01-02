import { sha256Hex } from './utils/sha256.js';
import { getTextEncoder } from './utils/utf8.js';

const SHA256_PREFIX = 'sha256-';
const DIGEST_PATTERN = /^sha256-[0-9a-f]{64}$/;
const CBOR_UTF8_DECODER = new TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
});
const UTF8_ENCODER = getTextEncoder();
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
  const out = new ByteWriter();
  encodeCbor(value, out, 1, new Set<object>());
  return out.finish();
}

/** Growing byte buffer. Large images encode millions of bytes. */
class ByteWriter {
  private bytes = new Uint8Array(256);
  private length = 0;

  push(byte: number): void {
    if (this.length === this.bytes.length) this.grow(1);
    this.bytes[this.length++] = byte;
  }

  append(bytes: Uint8Array): void {
    if (this.length + bytes.length > this.bytes.length) this.grow(bytes.length);
    this.bytes.set(bytes, this.length);
    this.length += bytes.length;
  }

  finish(): Uint8Array {
    return this.bytes.slice(0, this.length);
  }

  private grow(extra: number): void {
    const grown = new Uint8Array(
      Math.max(this.bytes.length * 2, this.length + extra)
    );
    grown.set(this.bytes);
    this.bytes = grown;
  }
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
  return `${SHA256_PREFIX}${sha256Hex(concat(UTF8_ENCODER.encode(`knolo:${domain}:v1\0`), view))}`;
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
  out: ByteWriter,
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
    if (isAscii(value)) {
      encodeLength(3, value.length, out);
      for (let i = 0; i < value.length; i++) out.push(value.charCodeAt(i));
      return;
    }
    if (hasLoneSurrogate(value)) {
      throw new Error('V5 CBOR strings must not contain lone surrogates.');
    }
    const bytes = UTF8_ENCODER.encode(value);
    encodeLength(3, bytes.length, out);
    out.append(bytes);
    return;
  }
  if (isUint8ArrayValue(value)) {
    const view = toUint8ArrayView(value, 'V5 CBOR byte string');
    encodeLength(2, view.length, out);
    out.append(view);
    return;
  }
  if (typeof value === 'number' || typeof value === 'bigint') {
    if (
      typeof value === 'number' &&
      (!Number.isSafeInteger(value) || Object.is(value, -0))
    )
      throw new Error('V5 CBOR numbers must be safe integers.');
    if (value >= 0) encodeLength(0, value, out);
    else encodeLength(1, -1n - BigInt(value), out);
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

function isAscii(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) > 0x7f) return false;
  }
  return true;
}

function encodeLength(
  major: number,
  length: number | bigint,
  out: ByteWriter
): void {
  if (length < 0 || length > 0xffffffffffffffffn) {
    throw new Error('V5 CBOR integer exceeds 64-bit range.');
  }
  const type = major << 5;
  if (length > 0xffffffff) {
    const n = BigInt(length);
    out.push(type | 27);
    for (let shift = 56n; shift >= 0n; shift -= 8n)
      out.push(Number((n >> shift) & 0xffn));
    return;
  }
  const n = Number(length);
  if (n < 24) {
    out.push(type | n);
    return;
  }
  const size = n <= 0xff ? 1 : n <= 0xffff ? 2 : 4;
  out.push(type | (size === 1 ? 24 : size === 2 ? 25 : 26));
  for (let shift = (size - 1) * 8; shift >= 0; shift -= 8)
    out.push((n >>> shift) & 0xff);
}

/** Orders by UTF-8 bytes. UTF-16 units agree with that below the surrogates. */
export function compareUtf8(a: string, b: string): number {
  const shorter = Math.min(a.length, b.length);
  let i = 0;
  while (i < shorter && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  const highest = Math.max(
    i > 0 ? a.charCodeAt(i - 1) : 0,
    i < a.length ? a.charCodeAt(i) : 0,
    i < b.length ? b.charCodeAt(i) : 0
  );
  if (highest < 0xd800) {
    return i < shorter
      ? a.charCodeAt(i) - b.charCodeAt(i)
      : a.length - b.length;
  }
  const aa = UTF8_ENCODER.encode(a),
    bb = UTF8_ENCODER.encode(b);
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
  if (!bytesEqual(canonicalCbor(value), snapshot))
    throw new Error('Non-canonical V5 CBOR payload.');
  return value;
}
export function decodeCbor(bytes: Uint8Array): CborValue {
  return decodeCanonicalCbor(bytes);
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
      try {
        return CBOR_UTF8_DECODER.decode(this.readBytes(this.readLength(ai)));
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
      for (let i = 0; i < length; i++) {
        const key = this.read(depth + 1);
        if (typeof key !== 'string')
          throw new Error('V5 CBOR map key must be text.');
        if (Object.prototype.hasOwnProperty.call(out, key))
          throw new Error('Duplicate V5 CBOR map key.');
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
  private readByte(): number {
    if (this.offset >= this.bytes.length)
      throw new Error('Truncated V5 CBOR value.');
    return this.bytes[this.offset++];
  }
  private readLength(ai: number): bigint {
    if (ai < 24) return BigInt(ai);
    if (ai === 24) return BigInt(this.readByte());
    if (ai === 25) return BigInt(this.readByte() * 256 + this.readByte());
    if (ai === 26)
      return BigInt(
        this.readByte() * 0x1000000 +
          this.readByte() * 0x10000 +
          this.readByte() * 0x100 +
          this.readByte()
      );
    if (ai === 27) {
      let value = 0n;
      for (let i = 0; i < 8; i++)
        value = (value << 8n) | BigInt(this.readByte());
      return value;
    }
    throw new Error('Indefinite-length V5 CBOR is not allowed.');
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
function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
