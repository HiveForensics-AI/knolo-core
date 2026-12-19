import { digestDomain } from '../../cbor.js';
import { VqfByteReader, checkBufferLimit } from './byte_reader.js';
import { VqfByteWriter } from './byte_writer.js';
import {
  decodeVqfEventPayload,
  encodeVqfEventPayload,
  type VqfEventStatistics,
} from './event_codec.js';
import {
  decodeVqfObjectPayload,
  encodeVqfObjectPayload,
  type VqfObjectStatistics,
} from './object_codec.js';
import {
  decodeVqfQueryIndexPayload,
  encodeVqfQueryIndexPayload,
  type VqfQueryIndexStatistics,
} from './query_index_codec.js';

const ENVELOPE_MAGIC = Uint8Array.of(0x56, 0x51, 0x46, 0x31); // VQF1
const ENVELOPE_VERSION = 1;
const MAX_SEGMENT_BYTES = 512 * 1024 * 1024;
export const VQF_ENVELOPE_HEADER_SIZE = 56;
export const VQF_OBJECT_CODEC_KIND = 1;
export const VQF_EVENT_CODEC_KIND = 2;
export const VQF_QUERY_INDEX_CODEC_KIND = 3;

const HAS_OWN = Object.prototype.hasOwnProperty;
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

function inspectUint8Array(
  value: unknown
): { buffer: ArrayBufferLike; byteOffset: number; byteLength: number } | null {
  if (
    typeof value !== 'object' ||
    value === null ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    return null;
  }
  try {
    const tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []);
    if (tag !== 'Uint8Array') return null;
    const buffer = REFLECT_APPLY(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike;
    if (isDetachedArrayBuffer(buffer)) return null;
    const byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, value, []) as number;
    const byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, value, []) as number;
    return { buffer, byteOffset, byteLength };
  } catch {
    return null;
  }
}

function snapshotUint8Array(value: unknown, maxBytes: number): Uint8Array | null {
  const info = inspectUint8Array(value);
  if (!info) return null;
  if (info.byteLength > maxBytes) {
    throw new RangeError('VQF buffer exceeds the segment limit.');
  }
  try {
    const view = new Uint8Array(info.buffer, info.byteOffset, info.byteLength);
    const copy = new Uint8Array(info.byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) return false;
      if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
        return false;
      }
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function isSupportedCodecKind(codecKind: unknown): codecKind is number {
  return (
    codecKind === VQF_OBJECT_CODEC_KIND ||
    codecKind === VQF_EVENT_CODEC_KIND ||
    codecKind === VQF_QUERY_INDEX_CODEC_KIND
  );
}

function parseEncodeOptions(options: unknown): { sourceSpans: boolean } {
  if (options === undefined) return { sourceSpans: true };
  if (!isPlainRecord(options)) {
    throw new TypeError('VQF envelope encode options must be a plain object.');
  }
  let hasSourceSpans: boolean;
  let rawSourceSpans: unknown;
  try {
    hasSourceSpans = REFLECT_APPLY(HAS_OWN, options, ['sourceSpans']);
    rawSourceSpans = hasSourceSpans ? options.sourceSpans : undefined;
  } catch {
    throw new TypeError('VQF envelope encode options could not be read.');
  }
  if (!hasSourceSpans || rawSourceSpans === undefined) {
    return { sourceSpans: true };
  }
  if (typeof rawSourceSpans !== 'boolean') {
    throw new TypeError('VQF envelope sourceSpans option must be a boolean.');
  }
  return { sourceSpans: rawSourceSpans };
}

export type VqfEnvelopeStatistics =
  | VqfObjectStatistics
  | VqfEventStatistics
  | VqfQueryIndexStatistics;

export type VqfEncodedEnvelope = {
  bytes: Uint8Array;
  logicalPayload: Uint8Array;
  body: Uint8Array;
  statistics: VqfEnvelopeStatistics;
};

function digestBytes(digest: string): Uint8Array {
  if (!/^sha256-[0-9a-f]{64}$/.test(digest))
    throw new Error('Invalid VQF digest.');
  const bytes = new Uint8Array(32);
  for (let i = 0; i < bytes.length; i++)
    bytes[i] = Number.parseInt(digest.slice(7 + i * 2, 9 + i * 2), 16);
  return bytes;
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.length === right.length && left.every((byte, i) => byte === right[i])
  );
}

export function isVqfEnvelope(bytes: Uint8Array): boolean {
  const info = inspectUint8Array(bytes);
  if (!info || info.byteLength < 4) return false;
  try {
    const header = new Uint8Array(info.buffer, info.byteOffset, 4);
    return equalBytes(header, ENVELOPE_MAGIC);
  } catch {
    return false;
  }
}

function physicalDigest(body: Uint8Array): Uint8Array {
  return digestBytes(digestDomain('vqf-physical', body));
}

export type VqfEnvelopeEncodeOptions = {
  sourceSpans?: boolean;
};

function codecBody(
  codecKind: number,
  logicalPayload: Uint8Array,
  sourceSpans: boolean
): { bytes: Uint8Array; statistics: VqfEnvelopeStatistics } {
  if (codecKind === VQF_OBJECT_CODEC_KIND) {
    return encodeVqfObjectPayload(logicalPayload, { sourceSpans });
  }
  if (codecKind === VQF_EVENT_CODEC_KIND)
    return encodeVqfEventPayload(logicalPayload);
  if (codecKind === VQF_QUERY_INDEX_CODEC_KIND)
    return encodeVqfQueryIndexPayload(logicalPayload);
  throw new Error('Unsupported VQF envelope codec kind.');
}

function decodeBody(
  codecKind: number,
  body: Uint8Array
): { logicalPayload: Uint8Array; statistics: VqfEnvelopeStatistics } {
  if (codecKind === VQF_OBJECT_CODEC_KIND) return decodeVqfObjectPayload(body);
  if (codecKind === VQF_EVENT_CODEC_KIND) return decodeVqfEventPayload(body);
  if (codecKind === VQF_QUERY_INDEX_CODEC_KIND)
    return decodeVqfQueryIndexPayload(body);
  throw new Error('Unsupported VQF envelope codec kind.');
}

export function encodeVqfEnvelope(
  codecKind: number,
  logicalPayload: Uint8Array,
  options?: VqfEnvelopeEncodeOptions
): VqfEncodedEnvelope {
  if (!isSupportedCodecKind(codecKind)) {
    throw new Error('Unsupported VQF envelope codec kind.');
  }
  const { sourceSpans } = parseEncodeOptions(options);
  const snapshot = snapshotUint8Array(logicalPayload, MAX_SEGMENT_BYTES);
  if (!snapshot) {
    throw new Error('Expected VQF logical payload bytes.');
  }
  checkBufferLimit(snapshot.length);
  const encoded = codecBody(codecKind, snapshot, sourceSpans);
  if (encoded.bytes.length > MAX_SEGMENT_BYTES - VQF_ENVELOPE_HEADER_SIZE)
    throw new RangeError('VQF physical envelope exceeds the segment limit.');
  const writer = new VqfByteWriter(MAX_SEGMENT_BYTES);
  writer.writeBytes(ENVELOPE_MAGIC);
  writer.writeByte(ENVELOPE_VERSION);
  writer.writeByte(codecKind);
  writer.writeUint16LE(0);
  writer.writeUint64LE(snapshot.length);
  writer.writeUint64LE(encoded.bytes.length);
  writer.writeBytes(physicalDigest(encoded.bytes));
  writer.writeBytes(encoded.bytes);
  return {
    bytes: writer.finish(),
    logicalPayload: snapshot,
    body: encoded.bytes,
    statistics: encoded.statistics,
  };
}

export function decodeVqfEnvelope(
  bytes: Uint8Array,
  expectedCodecKind: number
): {
  logicalPayload: Uint8Array;
  body: Uint8Array;
  statistics: VqfEnvelopeStatistics;
} {
  if (!isSupportedCodecKind(expectedCodecKind)) {
    throw new Error('Unsupported VQF envelope codec kind.');
  }
  const snapshot = snapshotUint8Array(bytes, MAX_SEGMENT_BYTES);
  if (!snapshot) {
    throw new Error('Expected VQF envelope bytes.');
  }
  checkBufferLimit(snapshot.length);
  if (snapshot.length < VQF_ENVELOPE_HEADER_SIZE)
    throw new Error('Truncated VQF envelope.');
  const reader = new VqfByteReader(snapshot);
  if (!equalBytes(reader.readBytes(4), ENVELOPE_MAGIC))
    throw new Error('Invalid VQF envelope magic.');
  if (reader.readByte() !== ENVELOPE_VERSION)
    throw new Error('Unsupported VQF envelope version.');
  const codecKind = reader.readByte();
  if (codecKind !== expectedCodecKind)
    throw new Error('VQF envelope codec kind does not match its segment.');
  if (reader.readUint16LE() !== 0)
    throw new Error('Unsupported VQF envelope flags.');
  const logicalLength = reader.readUint64LE();
  const bodyLength = reader.readUint64LE();
  if (
    logicalLength > BigInt(MAX_SEGMENT_BYTES) ||
    bodyLength > BigInt(snapshot.length - VQF_ENVELOPE_HEADER_SIZE) ||
    bodyLength !== BigInt(snapshot.length - VQF_ENVELOPE_HEADER_SIZE)
  ) {
    throw new Error('Invalid VQF envelope lengths.');
  }
  const declaredDigest = reader.readBytes(32);
  const body = reader.readBytes(Number(bodyLength));
  reader.assertFinished();
  if (!equalBytes(declaredDigest, physicalDigest(body)))
    throw new Error('VQF physical body digest mismatch.');
  const decoded = decodeBody(codecKind, body);
  if (decoded.logicalPayload.length !== Number(logicalLength))
    throw new Error('VQF logical payload length mismatch.');
  return {
    logicalPayload: decoded.logicalPayload,
    body,
    statistics: decoded.statistics,
  };
}
