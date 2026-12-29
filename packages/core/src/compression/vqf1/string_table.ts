import { VqfByteReader } from './byte_reader.js';
import { VqfByteWriter } from './byte_writer.js';
import {
  checkOrdinal,
  compareBytes,
  decodeString,
  encodeString,
  tableLimits,
  varintSize,
  type VqfTableLimits,
} from './table_utils.js';

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = Object.getOwnPropertyDescriptor(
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
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      // SharedArrayBuffer or non-ArrayBuffer
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, buffer, []);
      return false;
    } catch {
      // not SharedArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function snapshotUint8Array(value: unknown, maxBytes: number): Uint8Array {
  if (
    typeof value !== 'object' ||
    value === null ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    throw new TypeError('Expected VQF string table bytes.');
  }
  let buffer: ArrayBufferLike;
  let byteOffset: number;
  let byteLength: number;
  try {
    const tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []);
    if (tag !== 'Uint8Array') {
      throw new TypeError('Expected VQF string table bytes.');
    }
    buffer = REFLECT_APPLY(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike;
    if (isDetachedArrayBuffer(buffer)) {
      throw new TypeError('VQF string table buffer is detached.');
    }
    byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, value, []) as number;
    byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, value, []) as number;
  } catch (err) {
    if (err instanceof TypeError) throw err;
    throw new TypeError('Expected VQF string table bytes.');
  }
  if (byteLength > maxBytes) {
    throw new RangeError('VQF string table exceeds the byte limit.');
  }
  try {
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    throw new TypeError('VQF string table bytes could not be copied.');
  }
}

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get;
const DATA_VIEW_BUFFER = Object.getOwnPropertyDescriptor(DataView.prototype, 'buffer')?.get;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;

function hasBuiltinBrand(value: object): boolean {
  try { REFLECT_APPLY(DATE_GET_TIME, value, []); return true; } catch { /* not Date */ }
  try { REFLECT_APPLY(MAP_HAS, value, [undefined]); return true; } catch { /* not Map */ }
  try { REFLECT_APPLY(SET_HAS, value, [undefined]); return true; } catch { /* not Set */ }
  if (REGEXP_SOURCE) {
    try { REFLECT_APPLY(REGEXP_SOURCE, value, []); return true; } catch { /* not RegExp */ }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try { if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined) return true; } catch { /* not TypedArray */ }
  }
  if (DATA_VIEW_BUFFER) {
    try { REFLECT_APPLY(DATA_VIEW_BUFFER, value, []); return true; } catch { /* not DataView */ }
  }
  for (const fn of [STRING_VALUE_OF, NUMBER_VALUE_OF, BOOLEAN_VALUE_OF]) {
    try { REFLECT_APPLY(fn, value, []); return true; } catch { /* not boxed */ }
  }
  if (value instanceof Error) return true;
  return false;
}

function assertPlainOptions(options: unknown): VqfTableLimits {
  if (options === undefined) return {};
  if (!options || typeof options !== 'object') {
    throw new TypeError('VQF table options must be a plain object.');
  }
  try {
    if (ARRAY_IS_ARRAY(options)) {
      throw new TypeError('VQF table options must be a plain object.');
    }
    const proto = OBJ_GET_PROTOTYPE_OF(options);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (
        grandProto !== null ||
        REFLECT_APPLY(OBJ_TO_STRING, options, []) !== '[object Object]'
      ) {
        throw new TypeError('VQF table options must be a plain object.');
      }
    }
    if (hasBuiltinBrand(options)) {
      throw new TypeError('VQF table options must be a plain object.');
    }
  } catch (err) {
    if (err instanceof TypeError) throw err;
    throw new TypeError('VQF table options must be a plain object.');
  }
  return options as VqfTableLimits;
}

/** Prototype table: count, then (UTF-8 byte length, bytes). Value tags: 0 inline, 1 ordinal. */
export class VqfStringTable {
  private readonly ordinals: Map<string, number>;
  private constructor(
    private readonly values: string[],
    private readonly encoded: Uint8Array[],
    private readonly maxBytes: number
  ) {
    this.ordinals = new Map(values.map((value, i) => [value, i]));
  }

  get count(): number {
    return this.values.length;
  }
  get strings(): string[] {
    return [...this.values];
  }

  static build(
    input: Iterable<string>,
    options?: VqfTableLimits
  ): VqfStringTable {
    if (
      input === null ||
      input === undefined ||
      typeof (input as Iterable<string>)[Symbol.iterator] !== 'function'
    ) {
      throw new TypeError('VQF string table input must be iterable.');
    }
    const limits = tableLimits(assertPlainOptions(options));
    const candidates = new Map<
      string,
      { value: string; bytes: Uint8Array; count: number }
    >();
    let count = 0,
      total = 0;
    for (const value of input) {
      if (typeof value !== 'string') {
        throw new TypeError('VQF string table entries must be strings.');
      }
      if (++count > limits.maxEntries)
        throw new RangeError('VQF string input exceeds the entry limit.');
      const bytes = encodeString(value, limits.maxBytes - total);
      total += bytes.length;
      const existing = candidates.get(value);
      if (existing) existing.count++;
      else candidates.set(value, { value, bytes, count: 1 });
    }
    const values: string[] = [],
      encoded: Uint8Array[] = [];
    let tableBytes = 1;
    for (const entry of [...candidates.values()].sort((a, b) =>
      compareBytes(a.bytes, b.bytes)
    )) {
      const payloadCost = varintSize(entry.bytes.length) + entry.bytes.length;
      const countGrowth =
        varintSize(values.length + 1) - varintSize(values.length);
      const gain =
        entry.count * (1 + payloadCost - (1 + varintSize(values.length))) -
        payloadCost -
        countGrowth;
      if (gain <= 0) continue;
      tableBytes += payloadCost + countGrowth;
      if (tableBytes > limits.maxBytes)
        throw new RangeError('VQF string table exceeds the byte limit.');
      values.push(entry.value);
      encoded.push(entry.bytes);
    }
    if (tableBytes > limits.maxBytes)
      throw new RangeError('VQF string table exceeds the byte limit.');
    return new VqfStringTable(values, encoded, limits.maxBytes);
  }

  static decode(
    bytes: Uint8Array,
    options?: VqfTableLimits
  ): VqfStringTable {
    const limits = tableLimits(assertPlainOptions(options));
    const snapshot = snapshotUint8Array(bytes, limits.maxBytes);
    const reader = new VqfByteReader(snapshot, limits.maxBytes);
    const count = reader.readUVarintNumber(limits.maxEntries);
    if (count > reader.remaining)
      throw new Error('Truncated VQF string table.');
    const values: string[] = [],
      encoded: Uint8Array[] = [];
    for (let i = 0; i < count; i++) {
      const length = reader.readUVarintNumber(reader.remaining);
      const raw = reader.readBytes(length);
      if (i > 0 && compareBytes(encoded[i - 1], raw) >= 0)
        throw new Error('VQF string table is not strictly sorted.');
      values.push(decodeString(raw));
      encoded.push(raw);
    }
    reader.assertFinished();
    return new VqfStringTable(values, encoded, limits.maxBytes);
  }

  encode(): Uint8Array {
    const writer = new VqfByteWriter(this.maxBytes);
    writer.writeUVarint(this.count);
    for (const bytes of this.encoded) {
      writer.writeUVarint(bytes.length);
      writer.writeBytes(bytes);
    }
    return writer.finish();
  }

  stringAt(ordinal: number): string {
    checkOrdinal(ordinal, this.count);
    return this.values[ordinal];
  }
  ordinalOf(value: string): number | undefined {
    if (typeof value !== 'string') return undefined;
    return this.ordinals.get(value);
  }

  encodeValue(value: string): Uint8Array {
    if (typeof value !== 'string') {
      throw new TypeError('VQF string value must be a string.');
    }
    const writer = new VqfByteWriter(this.maxBytes);
    this.writeValue(value, writer);
    return writer.finish();
  }

  writeValue(value: string, writer: VqfByteWriter): void {
    if (typeof value !== 'string') {
      throw new TypeError('VQF string value must be a string.');
    }
    if (!(writer instanceof VqfByteWriter)) {
      throw new TypeError('Expected a VqfByteWriter instance.');
    }
    const ordinal = this.ordinalOf(value);
    const bytes = encodeString(value, this.maxBytes);
    if (
      ordinal !== undefined &&
      1 + varintSize(ordinal) < 1 + varintSize(bytes.length) + bytes.length
    ) {
      writer.writeByte(1);
      writer.writeUVarint(ordinal);
    } else {
      writer.writeByte(0);
      writer.writeUVarint(bytes.length);
      writer.writeBytes(bytes);
    }
  }

  decodeValue(bytes: Uint8Array): string {
    const snapshot = snapshotUint8Array(bytes, this.maxBytes);
    const reader = new VqfByteReader(snapshot, this.maxBytes);
    const value = this.readValue(reader);
    reader.assertFinished();
    return value;
  }

  readValue(reader: VqfByteReader): string {
    if (!(reader instanceof VqfByteReader)) {
      throw new TypeError('Expected a VqfByteReader instance.');
    }
    const tag = reader.readByte();
    let value: string;
    let rawLength: number;
    if (tag === 0) {
      const raw = reader.readBytes(reader.readUVarintNumber(reader.remaining));
      value = decodeString(raw);
      rawLength = raw.length;
    } else if (tag === 1) {
      if (this.count === 0) {
        throw new RangeError('VQF ordinal is out of range.');
      }
      const ord = reader.readUVarintNumber(this.count - 1);
      value = this.stringAt(ord);
      rawLength = this.encoded[ord].length;
    } else {
      throw new Error('Unknown VQF string tag.');
    }
    const ordinal = this.ordinalOf(value);
    const shouldReference =
      ordinal !== undefined &&
      1 + varintSize(ordinal) < 1 + varintSize(rawLength) + rawLength;
    if ((tag === 1) !== shouldReference)
      throw new Error('Non-canonical VQF string reference.');
    return value;
  }
}
