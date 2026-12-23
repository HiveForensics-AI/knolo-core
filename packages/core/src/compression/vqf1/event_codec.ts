import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  type CborValue,
} from '../../cbor.js';
import { VqfByteReader, checkBufferLimit } from './byte_reader.js';
import { VqfByteWriter } from './byte_writer.js';
import { VqfDigestTable } from './digest_table.js';
import { VqfStringTable } from './string_table.js';
import {
  encodeString,
  tableLimits,
  type VqfTableLimits,
} from './table_utils.js';

const EVENT_CODEC_VERSION = 1;
const KNOWN_EVENT_KEYS = new Set([
  'version',
  'id',
  'transactionId',
  'parents',
  'actor',
  'actorCounter',
  'kind',
  'target',
  'payload',
  'provenance',
]);

export type VqfEventCodecLimits = VqfTableLimits & {
  maxLogicalBytes?: number;
  maxPhysicalBytes?: number;
  maxEvents?: number;
  maxParents?: number;
  maxDigests?: number;
  maxStrings?: number;
};

export type VqfEventStatistics = {
  logicalBytes: number;
  physicalBytes: number;
  eventCount: number;
  parentReferenceCount: number;
  digestCount: number;
  stringCount: number;
};

export type VqfEncodedEventPayload = {
  bytes: Uint8Array;
  statistics: VqfEventStatistics;
};

type ParsedEvent = {
  version: number;
  id: string;
  transactionId: string;
  parents: string[];
  actor: string;
  actorCounter: number;
  kind: string;
  target: string;
  payload: string;
  provenance: Record<string, CborValue>;
  extra: Record<string, CborValue>;
};

type EventLimits = Required<
  Omit<VqfEventCodecLimits, 'maxEntries' | 'maxBytes'>
> & { maxTableBytes: number };

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

const DATE_GET_TIME = Date.prototype.getTime;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const REGEXP_SOURCE = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_PROTO = OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype);
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const UINT8_SET = Uint8Array.prototype.set;
const DATA_VIEW_BUFFER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  DataView.prototype,
  'buffer'
)?.get;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function ownField(value: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, value, [key]) ? value[key] : undefined;
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      return Boolean(REFLECT_APPLY(ARRAY_BUFFER_DETACHED, buffer, []));
    } catch {
      // SharedArrayBuffer or non-ArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer as ArrayBuffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyIntrinsicUint8Array(
  value: unknown,
  maxBytes: number,
  typeMessage: string,
  limitMessage: string
): Uint8Array {
  if (
    !value ||
    typeof value !== 'object' ||
    !TYPED_ARRAY_TO_STRING_TAG ||
    !TYPED_ARRAY_BUFFER ||
    !TYPED_ARRAY_BYTE_OFFSET ||
    !TYPED_ARRAY_BYTE_LENGTH
  ) {
    throw new Error(typeMessage);
  }
  let tag: unknown;
  try {
    tag = REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []);
  } catch {
    throw new Error(typeMessage);
  }
  if (tag !== 'Uint8Array') {
    throw new Error(typeMessage);
  }
  const buffer = REFLECT_APPLY(
    TYPED_ARRAY_BUFFER,
    value,
    []
  ) as ArrayBufferLike;
  if (isDetachedArrayBuffer(buffer)) {
    throw new TypeError('VQF event Uint8Array buffer is detached.');
  }
  const byteOffset = REFLECT_APPLY(
    TYPED_ARRAY_BYTE_OFFSET,
    value,
    []
  ) as number;
  const byteLength = REFLECT_APPLY(
    TYPED_ARRAY_BYTE_LENGTH,
    value,
    []
  ) as number;
  if (byteLength > maxBytes) {
    throw new RangeError(limitMessage);
  }
  const view = new Uint8Array(buffer, byteOffset, byteLength);
  const out = new Uint8Array(byteLength);
  REFLECT_APPLY(UINT8_SET, out, [view]);
  return out;
}

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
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
      if (REFLECT_APPLY(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function codecLimits(options: VqfEventCodecLimits = {}): EventLimits {
  if (!isPlainRecord(options)) {
    throw new TypeError('VQF event codec limits must be a plain object.');
  }
  const rawMaxEntries = ownField(options, 'maxEntries');
  const rawMaxBytes = ownField(options, 'maxBytes');
  if (Object.is(rawMaxEntries, -0)) {
    throw new RangeError('Invalid VQF table entry limit.');
  }
  if (Object.is(rawMaxBytes, -0)) {
    throw new RangeError('Invalid VQF buffer byte limit.');
  }
  const table = tableLimits({
    maxEntries: rawMaxEntries as number | undefined,
    maxBytes: rawMaxBytes as number | undefined,
  });
  const rawMaxLogicalBytes = ownField(options, 'maxLogicalBytes');
  const rawMaxPhysicalBytes = ownField(options, 'maxPhysicalBytes');
  const rawMaxEvents = ownField(options, 'maxEvents');
  const rawMaxParents = ownField(options, 'maxParents');
  const rawMaxDigests = ownField(options, 'maxDigests');
  const rawMaxStrings = ownField(options, 'maxStrings');

  const maxLogicalBytes =
    rawMaxLogicalBytes === undefined ? 512 * 1024 * 1024 : rawMaxLogicalBytes;
  const maxPhysicalBytes =
    rawMaxPhysicalBytes === undefined ? 512 * 1024 * 1024 : rawMaxPhysicalBytes;
  const maxEvents =
    rawMaxEvents === undefined ? table.maxEntries : rawMaxEvents;
  const maxParents =
    rawMaxParents === undefined ? table.maxEntries : rawMaxParents;
  const maxDigests =
    rawMaxDigests === undefined ? table.maxEntries : rawMaxDigests;
  const maxStrings =
    rawMaxStrings === undefined ? table.maxEntries : rawMaxStrings;

  if (Object.is(maxLogicalBytes, -0)) {
    throw new RangeError('Invalid VQF event codec maxLogicalBytes limit.');
  }
  if (Object.is(maxPhysicalBytes, -0)) {
    throw new RangeError('Invalid VQF event codec maxPhysicalBytes limit.');
  }
  checkBufferLimit(maxLogicalBytes as number);
  checkBufferLimit(maxPhysicalBytes as number);
  for (const [name, value] of Object.entries({
    maxEvents,
    maxParents,
    maxDigests,
    maxStrings,
  })) {
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      Object.is(value, -0) ||
      value > 1_000_000
    ) {
      throw new RangeError(`Invalid VQF event codec ${name} limit.`);
    }
  }
  return {
    maxLogicalBytes: maxLogicalBytes as number,
    maxPhysicalBytes: maxPhysicalBytes as number,
    maxEvents: maxEvents as number,
    maxParents: maxParents as number,
    maxDigests: maxDigests as number,
    maxStrings: maxStrings as number,
    maxTableBytes: table.maxBytes,
  };
}

function asRecord(
  value: CborValue | undefined,
  label: string
): Record<string, CborValue> {
  if (!isPlainRecord(value)) {
    throw new Error(`Invalid VQF ${label}.`);
  }
  return value as Record<string, CborValue>;
}

function asDigest(value: CborValue | undefined, label: string): string {
  if (typeof value !== 'string') throw new Error(`Invalid VQF event ${label}.`);
  VqfDigestTable.build([value], { maxEntries: 1, maxBytes: 33 });
  return value;
}

function asSafeNumber(value: CborValue | undefined, label: string): number {
  if (typeof value !== 'number' && typeof value !== 'bigint') {
    throw new Error(`Invalid VQF event ${label}.`);
  }
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0 || Object.is(number, -0))
    throw new Error(`Invalid VQF event ${label}.`);
  return number;
}

function parseEvents(
  logicalPayload: Uint8Array,
  limits: EventLimits
): ParsedEvent[] {
  if (logicalPayload.length > limits.maxLogicalBytes)
    throw new RangeError('VQF logical event payload exceeds its limit.');
  const value = decodeCanonicalCbor(logicalPayload);
  if (!Array.isArray(value)) throw new Error('Invalid VQF event payload.');
  if (value.length > limits.maxEvents)
    throw new RangeError('VQF event count exceeds its limit.');
  let parentCount = 0;
  return value.map((entry) => {
    const record = asRecord(entry, 'event record');
    const version = asSafeNumber(record.version, 'version');
    const id = asDigest(record.id, 'id');
    const transactionId = asDigest(record.transactionId, 'transaction ID');
    if (!Array.isArray(record.parents))
      throw new Error('Invalid VQF event parents.');
    const parents = record.parents.map((parent) =>
      asDigest(parent, 'parent digest')
    );
    parentCount += parents.length;
    if (parentCount > limits.maxParents)
      throw new RangeError('VQF event parent count exceeds its limit.');
    const actor = record.actor;
    const actorCounter = asSafeNumber(record.actorCounter, 'actor counter');
    const kind = record.kind;
    const target = asDigest(record.target, 'target');
    const payload = asDigest(record.payload, 'payload');
    const provenance = asRecord(record.provenance, 'event provenance');
    if (
      version !== 1 ||
      typeof actor !== 'string' ||
      actor.length === 0 ||
      actorCounter < 1 ||
      typeof kind !== 'string'
    ) {
      throw new Error('Invalid VQF event identity fields.');
    }
    const identity: Record<string, CborValue> = {
      version,
      transactionId,
      parents,
      actor,
      actorCounter,
      kind,
      target,
      payload,
      provenance,
    };
    if (digestDomain('event', canonicalCbor(identity)) !== id)
      throw new Error('VQF event identity mismatch.');
    const extra = Object.fromEntries(
      Object.entries(record).filter(([key]) => !KNOWN_EVENT_KEYS.has(key))
    );
    return {
      version,
      id,
      transactionId,
      parents,
      actor,
      actorCounter,
      kind,
      target,
      payload,
      provenance,
      extra,
    };
  });
}

function writeLengthDelimited(writer: VqfByteWriter, bytes: Uint8Array): void {
  writer.writeUVarint(bytes.length);
  writer.writeBytes(bytes);
}

function readLengthDelimited(
  reader: VqfByteReader,
  maximum: number
): Uint8Array {
  const length = reader.readUVarintNumber(Math.min(maximum, reader.remaining));
  return reader.readBytes(length);
}

function allDigests(events: ParsedEvent[]): string[] {
  return events.flatMap((event) => [
    event.id,
    event.transactionId,
    ...event.parents,
    event.target,
    event.payload,
  ]);
}

function encodeEvents(
  logicalPayload: Uint8Array,
  limits: EventLimits
): VqfEncodedEventPayload {
  const events = parseEvents(logicalPayload, limits);
  const digestTable = VqfDigestTable.build(allDigests(events), {
    maxEntries: limits.maxDigests,
    maxBytes: limits.maxTableBytes,
  });
  const stringTable = VqfStringTable.build(
    events.flatMap((event) => [event.actor, event.kind]),
    { maxEntries: limits.maxStrings, maxBytes: limits.maxTableBytes }
  );
  const writer = new VqfByteWriter(limits.maxPhysicalBytes);
  writer.writeByte(EVENT_CODEC_VERSION);
  writer.writeByte(0);
  writeLengthDelimited(writer, digestTable.encode());
  writeLengthDelimited(writer, stringTable.encode());
  writer.writeUVarint(events.length);
  let parentReferenceCount = 0;
  for (const event of events) {
    writer.writeUVarint(event.version);
    writer.writeUVarint(digestTable.ordinalOf(event.id));
    writer.writeUVarint(digestTable.ordinalOf(event.transactionId));
    writer.writeUVarint(event.parents.length);
    for (const parent of event.parents)
      writer.writeUVarint(digestTable.ordinalOf(parent));
    parentReferenceCount += event.parents.length;
    stringTable.writeValue(event.actor, writer);
    writer.writeUVarint(event.actorCounter);
    stringTable.writeValue(event.kind, writer);
    writer.writeUVarint(digestTable.ordinalOf(event.target));
    writer.writeUVarint(digestTable.ordinalOf(event.payload));
    writeLengthDelimited(writer, canonicalCbor(event.provenance));
    writeLengthDelimited(writer, canonicalCbor(event.extra));
  }
  const bytes = writer.finish();
  return {
    bytes,
    statistics: {
      logicalBytes: logicalPayload.length,
      physicalBytes: bytes.length,
      eventCount: events.length,
      parentReferenceCount,
      digestCount: digestTable.count,
      stringCount: stringTable.count,
    },
  };
}

export function encodeVqfEventPayload(
  logicalPayload: Uint8Array,
  options: { limits?: VqfEventCodecLimits } = {}
): VqfEncodedEventPayload {
  if (!isPlainRecord(options)) {
    throw new TypeError('VQF event codec options must be a plain object.');
  }
  const rawLimits = ownField(options, 'limits');
  const limits = codecLimits(rawLimits as VqfEventCodecLimits | undefined);
  const snapshot = copyIntrinsicUint8Array(
    logicalPayload,
    limits.maxLogicalBytes,
    'Expected VQF logical event bytes.',
    'VQF logical event payload exceeds its limit.'
  );
  return encodeEvents(snapshot, limits);
}

function cborHeadLength(value: number | bigint): number {
  const integer = BigInt(value);
  if (integer < 24n) return 1;
  if (integer <= 0xffn) return 2;
  if (integer <= 0xffffn) return 3;
  if (integer <= 0xffffffffn) return 5;
  return 9;
}

function cborLength(value: CborValue, maximum: number): number {
  if (value === null || typeof value === 'boolean') return 1;
  if (typeof value === 'number' || typeof value === 'bigint') {
    const integer = typeof value === 'number' ? BigInt(value) : value;
    return cborHeadLength(integer >= 0n ? integer : -1n - integer);
  }
  if (typeof value === 'string') {
    const length = encodeString(value, maximum).length;
    return cborHeadLength(length) + length;
  }
  if (value instanceof Uint8Array)
    return cborHeadLength(value.length) + value.length;
  let length = cborHeadLength(
    Array.isArray(value) ? value.length : Object.keys(value).length
  );
  const children = Array.isArray(value)
    ? value
    : Object.entries(value).flatMap(([key, entry]) => [key, entry]);
  for (const child of children) {
    length += cborLength(child as CborValue, maximum);
    if (length > maximum)
      throw new RangeError(
        'VQF reconstructed event payload exceeds its limit.'
      );
  }
  return length;
}

export function decodeVqfEventPayload(
  physicalBody: Uint8Array,
  options: { limits?: VqfEventCodecLimits } = {}
): { logicalPayload: Uint8Array; statistics: VqfEventStatistics } {
  if (!isPlainRecord(options)) {
    throw new TypeError('VQF event codec options must be a plain object.');
  }
  const rawLimits = ownField(options, 'limits');
  const limits = codecLimits(rawLimits as VqfEventCodecLimits | undefined);
  const snapshot = copyIntrinsicUint8Array(
    physicalBody,
    limits.maxPhysicalBytes,
    'Expected VQF event body bytes.',
    'VQF buffer exceeds its byte limit.'
  );
  const reader = new VqfByteReader(snapshot, limits.maxPhysicalBytes);
  if (reader.readByte() !== EVENT_CODEC_VERSION)
    throw new Error('Unsupported VQF event codec version.');
  if (reader.readByte() !== 0)
    throw new Error('Unsupported VQF event codec flags.');
  const digestTable = VqfDigestTable.decode(
    readLengthDelimited(reader, limits.maxTableBytes),
    { maxEntries: limits.maxDigests, maxBytes: limits.maxTableBytes }
  );
  const stringTable = VqfStringTable.decode(
    readLengthDelimited(reader, limits.maxTableBytes),
    { maxEntries: limits.maxStrings, maxBytes: limits.maxTableBytes }
  );
  const eventCount = reader.readUVarintNumber(limits.maxEvents);
  if (eventCount > reader.remaining)
    throw new Error('Truncated VQF event records.');
  const records: Record<string, CborValue>[] = [];
  let parentReferenceCount = 0;
  for (let i = 0; i < eventCount; i++) {
    const version = reader.readUVarintNumber();
    const id = digestTable.digestAt(reader.readUVarintNumber());
    const transactionId = digestTable.digestAt(reader.readUVarintNumber());
    const parentCount = reader.readUVarintNumber(
      limits.maxParents - parentReferenceCount
    );
    if (parentCount > reader.remaining)
      throw new Error('Truncated VQF event parents.');
    const parents: string[] = [];
    for (let j = 0; j < parentCount; j++)
      parents.push(digestTable.digestAt(reader.readUVarintNumber()));
    parentReferenceCount += parentCount;
    const actor = stringTable.readValue(reader);
    const actorCounter = reader.readUVarintNumber();
    const kind = stringTable.readValue(reader);
    const target = digestTable.digestAt(reader.readUVarintNumber());
    const payload = digestTable.digestAt(reader.readUVarintNumber());
    const provenance = asRecord(
      decodeCanonicalCbor(readLengthDelimited(reader, limits.maxLogicalBytes)),
      'event provenance'
    );
    const extra = asRecord(
      decodeCanonicalCbor(readLengthDelimited(reader, limits.maxLogicalBytes)),
      'event extensions'
    );
    if (Object.keys(extra).some((key) => KNOWN_EVENT_KEYS.has(key)))
      throw new Error('VQF event extensions contain a reserved key.');
    if (version !== 1 || actor.length === 0 || actorCounter < 1)
      throw new Error('Invalid VQF event identity fields.');
    const identity: Record<string, CborValue> = {
      version,
      transactionId,
      parents,
      actor,
      actorCounter,
      kind,
      target,
      payload,
      provenance,
    };
    if (digestDomain('event', canonicalCbor(identity)) !== id)
      throw new Error('VQF event identity mismatch.');
    records.push({ ...extra, id, ...identity } as Record<string, CborValue>);
  }
  reader.assertFinished();
  const logicalLength = cborLength(records, limits.maxLogicalBytes);
  if (logicalLength > limits.maxLogicalBytes)
    throw new RangeError('VQF logical event payload exceeds its limit.');
  const logicalPayload = canonicalCbor(records);
  if (logicalPayload.length !== logicalLength)
    throw new Error('VQF event payload length accounting mismatch.');
  const canonical = encodeEvents(logicalPayload, limits);
  if (
    canonical.bytes.length !== snapshot.length ||
    canonical.bytes.some((byte, index) => byte !== snapshot[index])
  ) {
    throw new Error('Non-canonical VQF event body.');
  }
  return { logicalPayload, statistics: canonical.statistics };
}
