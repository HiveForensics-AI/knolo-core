import { sha256Hex } from './utils/sha256.js';
import { getTextEncoder } from './utils/utf8.js';

const SHA256_PREFIX = 'sha256-';
const DIGEST_PATTERN = /^sha256-[0-9a-f]{64}$/;
const CBOR_UTF8_DECODER = new TextDecoder('utf-8', {
  fatal: true,
  ignoreBOM: true,
});
export const V5_MAX_CBOR_DEPTH = 32;
export const V5_MAX_SERIALIZATION_WORK = 5_000_000;
export const V5_MAX_SERIALIZATION_EXPANSION = 16;
export const V5_MAX_SERIALIZATION_BYTES = 520 * 1024 * 1024;

export type SerializationBudgetOptions = {
  maxWork?: number;
  maxExpansion?: number;
  maxBytes?: number;
  maxDepth?: number;
};

function addSaturated(a: number, b: number, cap: number): number {
  return a > cap - b ? cap + 1 : a + b;
}

function cborHeaderBytes(length: number): number {
  if (length < 24) return 1;
  if (length < 0x100) return 2;
  if (length < 0x10000) return 3;
  if (length < 0x100000000) return 5;
  return 9;
}

function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c < 0x80) {
      bytes += 1;
    } else if (c < 0x800) {
      bytes += 2;
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < value.length) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i += 1;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function cborNumberBytes(value: number): number {
  if (Number.isInteger(value) && Number.isSafeInteger(value)) {
    const magnitude = value >= 0 ? value : -1 - value;
    return cborHeaderBytes(magnitude);
  }
  return 9;
}

/**
 * Estimates the expanded serialization work (visited tree nodes) and exact
 * canonical CBOR byte length of a JSON/CBOR value in O(V + E) time over a DAG
 * by memoizing each shared object's weight and combining occurrences with
 * saturated addition.
 *
 * When `maxWork` is not explicitly passed, work is bounded by
 * `max(V5_MAX_SERIALIZATION_WORK, uniqueWork * maxExpansion)` while sparse
 * array holes remain capped at `V5_MAX_SERIALIZATION_WORK`: large non-DAG
 * payloads (such as images up to MAX_IMAGE_BYTES = 512 MiB and large query
 * histories) remain accepted up to `maxBytes`, while exponential DAGs and
 * sparse length bombs are rejected before any encoder allocates.
 *
 * Note: direct callers of `canonicalCbor` that pass hostile getters or Proxies
 * could mutate between this budget pass and encoding; all verified V5
 * entrypoints (`verifyKnoloReceiptBundleV1`, `queryKnowledgeImageV5`, etc.)
 * snapshot untrusted inputs once before calling this function.
 */
export function assertWithinSerializationBudget(
  value: unknown,
  options?: SerializationBudgetOptions
): { work: number; bytes: number; height: number } {
  const explicitMaxWork = options?.maxWork;
  const baseMaxWork = explicitMaxWork ?? V5_MAX_SERIALIZATION_WORK;
  const maxExpansion = options?.maxExpansion ?? V5_MAX_SERIALIZATION_EXPANSION;
  const maxBytes = options?.maxBytes ?? V5_MAX_SERIALIZATION_BYTES;
  const maxDepth = options?.maxDepth ?? 1024;
  let uniqueWork = 0;
  let totalHoles = 0;
  const effectiveMaxWork = (): number => {
    if (explicitMaxWork !== undefined) return explicitMaxWork;
    const expanded =
      uniqueWork > Math.floor((Number.MAX_SAFE_INTEGER - 1) / maxExpansion)
        ? Number.MAX_SAFE_INTEGER - 1
        : uniqueWork * maxExpansion;
    return Math.max(baseMaxWork, expanded);
  };
  // height is the container nesting below the node (0 for a container with
  // no container child), so a memoized DAG node reused deeper is still
  // checked against maxDepth.
  const memo = new WeakMap<
    object,
    { work: number; bytes: number; height: number }
  >();
  const active = new WeakSet<object>();

  const measure = (
    node: unknown,
    depth: number
  ): { work: number; bytes: number; height: number } => {
    if (node === null || node === undefined || typeof node === 'boolean') {
      uniqueWork += 1;
      return { work: 1, bytes: 1, height: -1 };
    }
    if (typeof node === 'number') {
      uniqueWork += 1;
      return { work: 1, bytes: cborNumberBytes(node), height: -1 };
    }
    if (typeof node === 'bigint') {
      uniqueWork += 1;
      return { work: 1, bytes: 9, height: -1 };
    }
    if (typeof node === 'string') {
      uniqueWork += 1;
      // Fast reject before scanning when even 1 byte per code unit exceeds maxBytes.
      if (node.length > maxBytes) {
        throw new Error('V5 serialization byte budget exceeded.');
      }
      const utf8Len = utf8ByteLength(node);
      const bytes = addSaturated(utf8Len, cborHeaderBytes(utf8Len), maxBytes);
      if (bytes > maxBytes) {
        throw new Error('V5 serialization byte budget exceeded.');
      }
      return { work: 1, bytes, height: -1 };
    }
    if (ArrayBuffer.isView(node)) {
      uniqueWork += 1;
      const byteLen = node.byteLength;
      const bytes = addSaturated(byteLen, cborHeaderBytes(byteLen), maxBytes);
      if (bytes > maxBytes) {
        throw new Error('V5 serialization byte budget exceeded.');
      }
      return { work: 1, bytes, height: -1 };
    }
    if (typeof node !== 'object') {
      uniqueWork += 1;
      return { work: 1, bytes: 9, height: -1 };
    }
    if (depth > maxDepth) {
      throw new Error('V5 serialization depth budget exceeded.');
    }
    const cached = memo.get(node);
    if (cached !== undefined) {
      if (depth + cached.height > maxDepth) {
        throw new Error('V5 serialization depth budget exceeded.');
      }
      return cached;
    }
    if (active.has(node)) {
      throw new Error('Circular structure cannot be serialized.');
    }
    active.add(node);
    uniqueWork += 1;
    let work = 1;
    let bytes = 0;
    let childHeight = -1;
    if (Array.isArray(node)) {
      bytes = cborHeaderBytes(node.length);
      // Measure every own array index that is present, including
      // non-enumerable ones and entries after a hole: canonicalizeJson's
      // Array.prototype.map skips holes but still expands later entries, so
      // stopping at the first hole would let [, dag] bypass the budget.
      // Object.getOwnPropertyNames only lists present keys (O(present entries)
      // for dictionary-mode sparse arrays, avoiding O(length) scans on huge
      // sparse length bombs).
      const names = Object.getOwnPropertyNames(node);
      let present = 0;
      for (let k = 0; k < names.length; k++) {
        const name = names[k];
        const i = Number(name);
        if (
          !Number.isInteger(i) ||
          i < 0 ||
          i >= node.length ||
          String(i) !== name
        ) {
          continue;
        }
        present += 1;
        const child = measure(node[i], depth + 1);
        if (child.height >= 0) {
          childHeight = Math.max(childHeight, child.height);
        }
        const workLimit = effectiveMaxWork();
        work = addSaturated(work, child.work, workLimit);
        bytes = addSaturated(bytes, child.bytes, maxBytes);
        if (work > workLimit) {
          throw new Error('V5 serialization work budget exceeded.');
        }
        if (bytes > maxBytes) {
          throw new Error('V5 serialization byte budget exceeded.');
        }
      }
      // JSON serialization walks every index 0..length-1: Array.prototype.map
      // allocates an array of that length and keeps the holes, and
      // JSON.stringify writes each hole as null. Charge every hole as one
      // unit of work and 5 bytes ("null,"), computed in O(1) from length, and
      // cap cumulative holes at baseMaxWork so a sparse length bomb such as
      // new Array(0xffffffff) is rejected here even inside a large payload.
      const holes = node.length - present;
      if (holes > 0) {
        totalHoles = addSaturated(totalHoles, holes, baseMaxWork);
        if (totalHoles > baseMaxWork) {
          throw new Error('V5 serialization work budget exceeded.');
        }
        const workLimit = effectiveMaxWork();
        work = addSaturated(work, holes, workLimit);
        bytes = addSaturated(
          bytes,
          holes > Math.floor(maxBytes / 5) ? maxBytes + 1 : holes * 5,
          maxBytes
        );
        if (work > workLimit) {
          throw new Error('V5 serialization work budget exceeded.');
        }
        if (bytes > maxBytes) {
          throw new Error('V5 serialization byte budget exceeded.');
        }
      }
    } else {
      const keys = Object.keys(node as Record<string, unknown>);
      bytes = cborHeaderBytes(keys.length);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        uniqueWork += 1;
        const keyUtf8Len = utf8ByteLength(key);
        const keyBytes = addSaturated(
          keyUtf8Len,
          cborHeaderBytes(keyUtf8Len),
          maxBytes
        );
        const child = measure(
          (node as Record<string, unknown>)[key],
          depth + 1
        );
        if (child.height >= 0) {
          childHeight = Math.max(childHeight, child.height);
        }
        const workLimit = effectiveMaxWork();
        work = addSaturated(
          work,
          addSaturated(1, child.work, workLimit),
          workLimit
        );
        bytes = addSaturated(
          bytes,
          addSaturated(keyBytes, child.bytes, maxBytes),
          maxBytes
        );
        if (work > workLimit) {
          throw new Error('V5 serialization work budget exceeded.');
        }
        if (bytes > maxBytes) {
          throw new Error('V5 serialization byte budget exceeded.');
        }
      }
    }
    active.delete(node);
    const result = { work, bytes, height: childHeight + 1 };
    memo.set(node, result);
    return result;
  };

  const total = measure(value, 1);
  if (total.work > effectiveMaxWork()) {
    throw new Error('V5 serialization work budget exceeded.');
  }
  if (total.bytes > maxBytes) {
    throw new Error('V5 serialization byte budget exceeded.');
  }
  return total;
}

export type Digest = string;

type CborPrimitive = null | boolean | number | bigint | string | Uint8Array;
export type CborValue =
  CborPrimitive | CborValue[] | { [key: string]: CborValue };

class CborSink {
  buf: Uint8Array;
  pos = 0;

  constructor(initialCapacity: number) {
    this.buf = new Uint8Array(Math.max(0, initialCapacity));
  }

  private ensure(extra: number): void {
    const needed = this.pos + extra;
    if (needed <= this.buf.length) return;
    let nextLen = Math.max(64, this.buf.length * 2);
    while (nextLen < needed) nextLen *= 2;
    const next = new Uint8Array(nextLen);
    next.set(this.buf.subarray(0, this.pos));
    this.buf = next;
  }

  pushByte(b: number): void {
    this.ensure(1);
    this.buf[this.pos++] = b;
  }

  pushBytes(bytes: Uint8Array): void {
    this.ensure(bytes.length);
    this.buf.set(bytes, this.pos);
    this.pos += bytes.length;
  }

  finish(): Uint8Array {
    return this.pos === this.buf.length
      ? this.buf
      : this.buf.subarray(0, this.pos);
  }
}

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
  const budget = assertWithinSerializationBudget(value);
  const out = new CborSink(budget.bytes);
  encodeCbor(value, out);
  return out.finish();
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

export function digestBytes(digest: Digest): Uint8Array {
  if (typeof digest !== 'string' || !DIGEST_PATTERN.test(digest)) {
    throw new Error(`Invalid digest: ${String(digest)}`);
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

function encodeCbor(value: CborValue, out: CborSink, depth = 1): void {
  if (isCborContainer(value) && depth > V5_MAX_CBOR_DEPTH) {
    throw new Error('V5 CBOR nesting exceeds the limit.');
  }
  if (value === null) {
    out.pushByte(0xf6);
    return;
  }
  if (typeof value === 'boolean') {
    out.pushByte(value ? 0xf5 : 0xf4);
    return;
  }
  if (typeof value === 'string') {
    if (hasLoneSurrogate(value)) {
      throw new Error('V5 CBOR strings must not contain lone surrogates.');
    }
    const bytes = getTextEncoder().encode(value);
    encodeLength(3, bytes.length, out);
    out.pushBytes(bytes);
    return;
  }
  if (isUint8ArrayValue(value)) {
    const view = toUint8ArrayView(value, 'V5 CBOR byte string');
    encodeLength(2, view.length, out);
    out.pushBytes(view);
    return;
  }
  if (typeof value === 'number' || typeof value === 'bigint') {
    if (typeof value === 'number' && !Number.isSafeInteger(value))
      throw new Error('V5 CBOR numbers must be safe integers.');
    const n = typeof value === 'number' ? BigInt(value) : value;
    if (n >= 0n) encodeLength(0, n, out);
    else encodeLength(1, -1n - n, out);
    return;
  }
  if (Array.isArray(value)) {
    encodeLength(4, value.length, out);
    for (let i = 0; i < value.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(value, i)) {
        throw new Error('Sparse arrays are not supported in V5 CBOR.');
      }
      encodeCbor(value[i], out, depth + 1);
    }
    return;
  }
  if (!isPlainCborObject(value)) {
    throw new Error('Unsupported V5 CBOR value.');
  }
  const entries = Object.entries(value).sort(([a], [b]) => compareUtf8(a, b));
  encodeLength(5, entries.length, out);
  for (const [key, item] of entries) {
    encodeCbor(key, out, depth + 1);
    encodeCbor(item, out, depth + 1);
  }
}

function encodeLength(
  major: number,
  length: number | bigint,
  out: CborSink
): void {
  const n = BigInt(length);
  if (n < 0n || n > 0xffffffffffffffffn) {
    throw new Error('V5 CBOR integer exceeds 64-bit range.');
  }
  if (n < 24n) {
    out.pushByte((major << 5) | Number(n));
  } else if (n <= 0xffn) {
    out.pushByte((major << 5) | 24);
    out.pushByte(Number(n));
  } else if (n <= 0xffffn) {
    out.pushByte((major << 5) | 25);
    out.pushByte(Number(n >> 8n));
    out.pushByte(Number(n & 0xffn));
  } else if (n <= 0xffffffffn) {
    out.pushByte((major << 5) | 26);
    out.pushByte(Number((n >> 24n) & 0xffn));
    out.pushByte(Number((n >> 16n) & 0xffn));
    out.pushByte(Number((n >> 8n) & 0xffn));
    out.pushByte(Number(n & 0xffn));
  } else {
    out.pushByte((major << 5) | 27);
    for (let shift = 56n; shift >= 0n; shift -= 8n)
      out.pushByte(Number((n >> shift) & 0xffn));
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
  const reader = new CborReader(view);
  const value = reader.read();
  if (!reader.done) throw new Error('Trailing bytes in V5 CBOR payload.');
  if (!bytesEqual(canonicalCbor(value), view))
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
  return a.length === b.length && a.every((byte, index) => byte === b[index]);
}
