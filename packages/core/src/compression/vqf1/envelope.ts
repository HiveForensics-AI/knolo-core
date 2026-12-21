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
export const VQF_ENVELOPE_HEADER_SIZE = 56;
export const VQF_OBJECT_CODEC_KIND = 1;
export const VQF_EVENT_CODEC_KIND = 2;
export const VQF_QUERY_INDEX_CODEC_KIND = 3;

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)?.get;

function isRealArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !arrayBufferByteLengthGetter) {
    return false;
  }
  try {
    arrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isRealSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    !sharedArrayBufferByteLengthGetter
  ) {
    return false;
  }
  try {
    sharedArrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (arrayBufferDetachedGetter) {
    return Boolean(arrayBufferDetachedGetter.call(buffer));
  }
  try {
    arrayBufferSlice.call(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return null;
  }
  try {
    if (typedArrayTagGetter?.call(value) !== 'Uint8Array') return null;
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return null;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return null;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(value))
      : (value as Uint8Array).byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(value))
      : (value as Uint8Array).byteLength;
    checkBufferLimit(byteLength);
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch (err) {
    if (err instanceof RangeError) throw err;
    return null;
  }
}

export type VqfEnvelopeStatistics =
  VqfObjectStatistics | VqfEventStatistics | VqfQueryIndexStatistics;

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
  if (!bytes || typeof bytes !== 'object' || !ArrayBuffer.isView(bytes)) {
    return false;
  }
  try {
    if (typedArrayTagGetter?.call(bytes) !== 'Uint8Array') return false;
    const buffer = typedArrayBufferGetter
      ? (typedArrayBufferGetter.call(bytes) as ArrayBufferLike)
      : bytes.buffer;
    if (isRealArrayBuffer(buffer)) {
      if (isDetachedArrayBuffer(buffer)) return false;
    } else if (!isRealSharedArrayBuffer(buffer)) {
      return false;
    }
    const byteOffset = typedArrayByteOffsetGetter
      ? Number(typedArrayByteOffsetGetter.call(bytes))
      : bytes.byteOffset;
    const byteLength = typedArrayByteLengthGetter
      ? Number(typedArrayByteLengthGetter.call(bytes))
      : bytes.byteLength;
    if (byteLength < 4) return false;
    const magic = new Uint8Array(buffer, byteOffset, 4);
    return equalBytes(magic, ENVELOPE_MAGIC);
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
  options: VqfEnvelopeEncodeOptions = {}
): { bytes: Uint8Array; statistics: VqfEnvelopeStatistics } {
  if (codecKind === VQF_OBJECT_CODEC_KIND) {
    const encoded = encodeVqfObjectPayload(logicalPayload, {
      sourceSpans: options.sourceSpans !== false,
    });
    return encoded;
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
  options: VqfEnvelopeEncodeOptions = {}
): VqfEncodedEnvelope {
  const payload = copyNonDetachedUint8Array(logicalPayload);
  if (!payload) throw new Error('Expected VQF logical payload bytes.');
  checkBufferLimit(payload.length);
  const encoded = codecBody(codecKind, payload, options);
  if (encoded.bytes.length > 512 * 1024 * 1024 - VQF_ENVELOPE_HEADER_SIZE)
    throw new RangeError('VQF physical envelope exceeds the segment limit.');
  const writer = new VqfByteWriter(512 * 1024 * 1024);
  writer.writeBytes(ENVELOPE_MAGIC);
  writer.writeByte(ENVELOPE_VERSION);
  writer.writeByte(codecKind);
  writer.writeUint16LE(0);
  writer.writeUint64LE(payload.length);
  writer.writeUint64LE(encoded.bytes.length);
  writer.writeBytes(physicalDigest(encoded.bytes));
  writer.writeBytes(encoded.bytes);
  return {
    bytes: writer.finish(),
    logicalPayload: payload,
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
  const snapped = copyNonDetachedUint8Array(bytes);
  if (!snapped) throw new Error('Expected VQF envelope bytes.');
  checkBufferLimit(snapped.length);
  if (snapped.length < VQF_ENVELOPE_HEADER_SIZE)
    throw new Error('Truncated VQF envelope.');
  const reader = new VqfByteReader(snapped);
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
    logicalLength > BigInt(512 * 1024 * 1024) ||
    bodyLength > BigInt(snapped.length - VQF_ENVELOPE_HEADER_SIZE) ||
    bodyLength !== BigInt(snapped.length - VQF_ENVELOPE_HEADER_SIZE)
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
