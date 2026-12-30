import { asU64, writeUVarint } from './varint.js';
import { checkBufferLimit, MAX_VQF_BUFFER_BYTES } from './byte_reader.js';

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

function snapshotUint8Array(bytes: unknown): Uint8Array {
  if (
    !bytes ||
    typeof bytes !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    throw new TypeError('Expected a Uint8Array for VQF byte output.');
  }
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, bytes, []);
  } catch {
    throw new TypeError('Expected a Uint8Array for VQF byte output.');
  }
  if (tag !== 'Uint8Array') {
    throw new TypeError('Expected a Uint8Array for VQF byte output.');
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
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const out = new Uint8Array(byteLength);
    REFLECT_APPLY(UINT8_SET, out, [view]);
    return out;
  } catch {
    throw new TypeError('Detached or invalid Uint8Array for VQF byte output.');
  }
}

/** Bounded growable output; values and capacity are checked before mutation. */
export class VqfByteWriter {
  private bytes: Uint8Array;
  private cursor = 0;

  constructor(private readonly maxBytes = MAX_VQF_BUFFER_BYTES) {
    if (typeof maxBytes === 'number' && Object.is(maxBytes, -0)) {
      throw new RangeError('Invalid VQF byte buffer limit.');
    }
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
    REFLECT_APPLY(UINT8_SET, next, [this.bytes]);
    this.bytes = next;
  }

  private checkInteger(value: number, maximum: number): void {
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      Object.is(value, -0) ||
      value < 0 ||
      value > maximum
    ) {
      throw new RangeError('Invalid VQF fixed-width unsigned integer.');
    }
  }

  writeByte(value: number): void {
    this.checkInteger(value, 0xff);
    this.reserve(1);
    this.bytes[this.cursor++] = value;
  }

  writeBytes(bytes: Uint8Array): void {
    const snapshot = snapshotUint8Array(bytes);
    this.reserve(snapshot.length);
    REFLECT_APPLY(UINT8_SET, this.bytes, [snapshot, this.cursor]);
    this.cursor += snapshot.length;
  }

  writeUint16LE(value: number): void {
    this.checkInteger(value, 0xffff);
    this.reserve(2);
    new DataView(this.bytes.buffer).setUint16(this.cursor, value, true);
    this.cursor += 2;
  }

  writeUint32LE(value: number): void {
    this.checkInteger(value, 0xffffffff);
    this.reserve(4);
    new DataView(this.bytes.buffer).setUint32(this.cursor, value, true);
    this.cursor += 4;
  }

  writeUint64LE(value: number | bigint): void {
    const integer = asU64(value);
    this.reserve(8);
    new DataView(this.bytes.buffer).setBigUint64(this.cursor, integer, true);
    this.cursor += 8;
  }

  writeUVarint(value: number | bigint): void {
    const bytes: number[] = [];
    writeUVarint(value, bytes);
    this.reserve(bytes.length);
    REFLECT_APPLY(UINT8_SET, this.bytes, [bytes, this.cursor]);
    this.cursor += bytes.length;
  }

  /** Returns an independent snapshot; subsequent writes cannot change it. */
  finish(): Uint8Array {
    const out = new Uint8Array(this.cursor);
    REFLECT_APPLY(UINT8_SET, out, [
      new Uint8Array(this.bytes.buffer, this.bytes.byteOffset, this.cursor),
    ]);
    return out;
  }
}
