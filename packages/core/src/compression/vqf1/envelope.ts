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
const OWN = Object.prototype.hasOwnProperty;
export const VQF_ENVELOPE_HEADER_SIZE = 56;
export const VQF_OBJECT_CODEC_KIND = 1;
export const VQF_EVENT_CODEC_KIND = 2;
export const VQF_QUERY_INDEX_CODEC_KIND = 3;

export type VqfEnvelopeStatistics =
  VqfObjectStatistics | VqfEventStatistics | VqfQueryIndexStatistics;

export type VqfEncodedEnvelope = {
  bytes: Uint8Array;
  logicalPayload: Uint8Array;
  body: Uint8Array;
  statistics: VqfEnvelopeStatistics;
};

const OBJ_TO_STRING = Object.prototype.toString;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError(v: unknown): boolean }).isError
    : undefined;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_VALUE_OF = [
  Boolean.prototype.valueOf,
  Number.prototype.valueOf,
  String.prototype.valueOf,
  Symbol.prototype.valueOf,
  ...(typeof BigInt === 'function' ? [BigInt.prototype.valueOf] : []),
];
const PROBE_OBJ = {};
const NOOP = (): void => {};

function hasExoticBrand(value: object): boolean {
  if (ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  if (OWN.call(value, Symbol.toStringTag)) return true;
  if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) !== undefined) return true;
    } catch {
      /* not TypedArray */
    }
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Date */
  }
  if (REGEXP_SOURCE) {
    try {
      REGEXP_SOURCE.call(value);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  try {
    MAP_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Map */
  }
  try {
    SET_HAS.call(value, undefined);
    return true;
  } catch {
    /* not Set */
  }
  try {
    WEAK_MAP_HAS.call(value, PROBE_OBJ);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, PROBE_OBJ);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {
    /* not Promise */
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (DATA_VIEW_BYTE_LENGTH) {
    try {
      DATA_VIEW_BYTE_LENGTH.call(value);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, PROBE_OBJ);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of BOXED_VALUE_OF) {
    try {
      fn.call(value);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value) || ArrayBuffer.isView(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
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

function resolveSourceSpans(options: unknown): boolean {
  if (options === undefined) return true;
  if (!isPlainObject(options)) {
    throw new TypeError('Expected VQF envelope encode options object.');
  }
  if (!OWN.call(options, 'sourceSpans') || options.sourceSpans === undefined)
    return true;
  if (typeof options.sourceSpans !== 'boolean') {
    throw new TypeError('Expected VQF sourceSpans option to be a boolean.');
  }
  return options.sourceSpans;
}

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
  return (
    bytes instanceof Uint8Array &&
    bytes.length >= 4 &&
    equalBytes(bytes.subarray(0, 4), ENVELOPE_MAGIC)
  );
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
  if (!(logicalPayload instanceof Uint8Array))
    throw new Error('Expected VQF logical payload bytes.');
  const sourceSpans = resolveSourceSpans(options);
  if (!isSupportedCodecKind(codecKind))
    throw new Error('Unsupported VQF envelope codec kind.');
  checkBufferLimit(logicalPayload.length);
  const encoded = codecBody(codecKind, logicalPayload, sourceSpans);
  if (encoded.bytes.length > 512 * 1024 * 1024 - VQF_ENVELOPE_HEADER_SIZE)
    throw new RangeError('VQF physical envelope exceeds the segment limit.');
  const writer = new VqfByteWriter(512 * 1024 * 1024);
  writer.writeBytes(ENVELOPE_MAGIC);
  writer.writeByte(ENVELOPE_VERSION);
  writer.writeByte(codecKind);
  writer.writeUint16LE(0);
  writer.writeUint64LE(logicalPayload.length);
  writer.writeUint64LE(encoded.bytes.length);
  writer.writeBytes(physicalDigest(encoded.bytes));
  writer.writeBytes(encoded.bytes);
  return {
    bytes: writer.finish(),
    logicalPayload: logicalPayload.slice(),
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
  if (!(bytes instanceof Uint8Array))
    throw new Error('Expected VQF envelope bytes.');
  if (!isSupportedCodecKind(expectedCodecKind))
    throw new Error('Unsupported VQF envelope codec kind.');
  checkBufferLimit(bytes.length);
  if (bytes.length < VQF_ENVELOPE_HEADER_SIZE)
    throw new Error('Truncated VQF envelope.');
  const reader = new VqfByteReader(bytes);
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
    bodyLength > BigInt(bytes.length - VQF_ENVELOPE_HEADER_SIZE) ||
    bodyLength !== BigInt(bytes.length - VQF_ENVELOPE_HEADER_SIZE)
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
