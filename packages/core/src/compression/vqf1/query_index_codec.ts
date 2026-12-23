import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  type CborValue,
} from '../../cbor.js';
import { VqfByteReader, checkBufferLimit } from './byte_reader.js';
import { VqfByteWriter } from './byte_writer.js';
import { VqfDigestTable } from './digest_table.js';
import {
  readIncreasingUIntList,
  writeIncreasingUIntList,
} from './integer_list.js';
import { VqfStringTable } from './string_table.js';
import {
  compareBytes,
  encodeString,
  tableLimits,
  type VqfTableLimits,
} from './table_utils.js';

const QUERY_INDEX_CODEC_VERSION = 1;

export type VqfQueryIndexCodecLimits = VqfTableLimits & {
  maxLogicalBytes?: number;
  maxPhysicalBytes?: number;
  maxObjects?: number;
  maxPostings?: number;
  maxKeys?: number;
  maxDigests?: number;
  maxStrings?: number;
};

export type VqfQueryIndexStatistics = {
  logicalBytes: number;
  physicalBytes: number;
  objectCount: number;
  kindKeyCount: number;
  fieldKeyCount: number;
  postingIdCount: number;
  digestCount: number;
  stringCount: number;
};

export type VqfEncodedQueryIndexPayload = {
  bytes: Uint8Array;
  statistics: VqfQueryIndexStatistics;
};

type ParsedIndex = {
  version: 1;
  stateRoot: string;
  objectIds: string[];
  kindPostings: Record<string, string[]>;
  fieldPostings: Record<string, string[]>;
  indexRoot: string;
};

type IndexLimits = Required<
  Omit<VqfQueryIndexCodecLimits, 'maxEntries' | 'maxBytes'>
> & { maxTableBytes: number };

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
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

function setOwnData<T>(obj: Record<string, T>, key: string, value: T): void {
  OBJ_DEFINE_PROPERTY(obj, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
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
    throw new TypeError('VQF query-index Uint8Array buffer is detached.');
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
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function codecLimits(options: VqfQueryIndexCodecLimits = {}): IndexLimits {
  if (!isPlainRecord(options)) {
    throw new TypeError('VQF query-index codec limits must be a plain object.');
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
  const rawMaxObjects = ownField(options, 'maxObjects');
  const rawMaxPostings = ownField(options, 'maxPostings');
  const rawMaxKeys = ownField(options, 'maxKeys');
  const rawMaxDigests = ownField(options, 'maxDigests');
  const rawMaxStrings = ownField(options, 'maxStrings');

  const maxLogicalBytes =
    rawMaxLogicalBytes === undefined ? 512 * 1024 * 1024 : rawMaxLogicalBytes;
  const maxPhysicalBytes =
    rawMaxPhysicalBytes === undefined ? 512 * 1024 * 1024 : rawMaxPhysicalBytes;
  const maxObjects =
    rawMaxObjects === undefined ? table.maxEntries : rawMaxObjects;
  const maxPostings =
    rawMaxPostings === undefined ? table.maxEntries : rawMaxPostings;
  const maxKeys = rawMaxKeys === undefined ? table.maxEntries : rawMaxKeys;
  const maxDigests =
    rawMaxDigests === undefined ? table.maxEntries : rawMaxDigests;
  const maxStrings =
    rawMaxStrings === undefined ? table.maxEntries : rawMaxStrings;

  if (Object.is(maxLogicalBytes, -0)) {
    throw new RangeError(
      'Invalid VQF query-index codec maxLogicalBytes limit.'
    );
  }
  if (Object.is(maxPhysicalBytes, -0)) {
    throw new RangeError(
      'Invalid VQF query-index codec maxPhysicalBytes limit.'
    );
  }
  checkBufferLimit(maxLogicalBytes as number);
  checkBufferLimit(maxPhysicalBytes as number);
  for (const [name, value] of Object.entries({
    maxObjects,
    maxPostings,
    maxKeys,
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
      throw new RangeError(`Invalid VQF query-index codec ${name} limit.`);
    }
  }
  return {
    maxLogicalBytes: maxLogicalBytes as number,
    maxPhysicalBytes: maxPhysicalBytes as number,
    maxObjects: maxObjects as number,
    maxPostings: maxPostings as number,
    maxKeys: maxKeys as number,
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
  if (typeof value !== 'string')
    throw new Error(`Invalid VQF query-index ${label}.`);
  VqfDigestTable.build([value], { maxEntries: 1, maxBytes: 33 });
  return value;
}

function compareUtf8(left: string, right: string): number {
  return compareBytes(
    encodeString(left, Number.MAX_SAFE_INTEGER),
    encodeString(right, Number.MAX_SAFE_INTEGER)
  );
}

function asSortedDigests(
  value: CborValue | undefined,
  allowed: Set<string> | undefined,
  label: string,
  maximum: number
): string[] {
  if (!Array.isArray(value)) throw new Error(`Invalid VQF ${label}.`);
  if (value.length > maximum)
    throw new RangeError(`VQF ${label} exceed their limit.`);
  const ids = value.map((entry) => asDigest(entry, label));
  for (let i = 0; i < ids.length; i++) {
    if (i > 0 && compareUtf8(ids[i - 1], ids[i]) >= 0)
      throw new Error(`VQF ${label} are not strictly sorted.`);
    if (allowed && !allowed.has(ids[i]))
      throw new Error(`VQF ${label} reference unknown objects.`);
  }
  return ids;
}

function asPostings(
  value: CborValue | undefined,
  objectIds: Set<string>,
  label: string,
  limits: IndexLimits,
  postingCount: { value: number }
): Record<string, string[]> {
  const record = asRecord(value, label);
  const keys = Object.keys(record).sort(compareUtf8);
  if (keys.length > limits.maxKeys)
    throw new RangeError(`VQF ${label} exceed their key limit.`);
  const out: Record<string, string[]> = {};
  for (const key of keys) {
    encodeString(key, limits.maxLogicalBytes);
    const ids = asSortedDigests(
      record[key],
      objectIds,
      `${label} postings`,
      limits.maxPostings - postingCount.value
    );
    postingCount.value += ids.length;
    if (postingCount.value > limits.maxPostings)
      throw new RangeError('VQF query-index postings exceed their limit.');
    setOwnData(out, key, ids);
  }
  return out;
}

function parseIndex(
  logicalPayload: Uint8Array,
  limits: IndexLimits
): ParsedIndex {
  if (logicalPayload.length > limits.maxLogicalBytes)
    throw new RangeError('VQF logical query-index payload exceeds its limit.');
  const record = asRecord(
    decodeCanonicalCbor(logicalPayload),
    'query-index payload'
  );
  const version = record.version;
  if (version !== 1 && version !== 1n)
    throw new Error('Unsupported VQF query-index version.');
  const stateRoot = asDigest(record.stateRoot, 'state root');
  const objectIds = asSortedDigests(
    record.objectIds,
    undefined,
    'query-index object IDs',
    limits.maxObjects
  );
  const allowed = new Set(objectIds);
  const postingCount = { value: 0 };
  const kindPostings = asPostings(
    record.kindPostings,
    allowed,
    'kind postings',
    limits,
    postingCount
  );
  const fieldPostings = asPostings(
    record.fieldPostings,
    allowed,
    'field postings',
    limits,
    postingCount
  );
  const indexRoot = asDigest(record.indexRoot, 'index root');
  const body = {
    fieldPostings,
    kindPostings,
    objectIds,
    stateRoot,
    version: 1 as const,
  };
  if (digestDomain('query-index', canonicalCbor(body)) !== indexRoot)
    throw new Error('VQF query-index root mismatch.');
  return {
    version: 1,
    stateRoot,
    objectIds,
    kindPostings,
    fieldPostings,
    indexRoot,
  };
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

function postingKeys(index: ParsedIndex): string[] {
  return [
    ...Object.keys(index.kindPostings),
    ...Object.keys(index.fieldPostings),
  ];
}

function writePostings(
  writer: VqfByteWriter,
  postings: Record<string, string[]>,
  objectOrdinals: Map<string, number>,
  stringTable: VqfStringTable,
  maxPostings: number
): number {
  const keys = Object.keys(postings).sort(compareUtf8);
  writer.writeUVarint(keys.length);
  let postingIdCount = 0;
  for (const key of keys) {
    stringTable.writeValue(key, writer);
    const ordinals = postings[key].map((id) => {
      const ordinal = objectOrdinals.get(id);
      if (ordinal === undefined)
        throw new Error(
          'VQF query-index posting references an unknown object.'
        );
      return ordinal;
    });
    postingIdCount += ordinals.length;
    if (postingIdCount > maxPostings)
      throw new RangeError('VQF query-index postings exceed their limit.');
    writeIncreasingUIntList(ordinals, writer);
  }
  return postingIdCount;
}

function readPostings(
  reader: VqfByteReader,
  objectIds: string[],
  stringTable: VqfStringTable,
  limits: IndexLimits,
  postingCount: { value: number }
): Record<string, string[]> {
  const keyCount = reader.readUVarintNumber(limits.maxKeys);
  const out: Record<string, string[]> = {};
  let previousKey: string | undefined;
  for (let i = 0; i < keyCount; i++) {
    const key = stringTable.readValue(reader);
    if (previousKey !== undefined && compareUtf8(previousKey, key) >= 0)
      throw new Error('VQF query-index posting keys are not strictly sorted.');
    const remaining = limits.maxPostings - postingCount.value;
    const maxCount =
      objectIds.length === 0 ? 0 : Math.min(remaining, objectIds.length);
    const ordinals = readIncreasingUIntList(reader, {
      maxCount,
      maxValue: objectIds.length === 0 ? 0 : objectIds.length - 1,
    });
    postingCount.value += ordinals.length;
    if (postingCount.value > limits.maxPostings)
      throw new RangeError('VQF query-index postings exceed their limit.');
    setOwnData(
      out,
      key,
      ordinals.map((ordinal) => {
        if (ordinal >= objectIds.length)
          throw new RangeError('Invalid VQF query-index object ordinal.');
        return objectIds[ordinal];
      })
    );
    previousKey = key;
  }
  return out;
}

function encodeIndex(
  logicalPayload: Uint8Array,
  limits: IndexLimits
): VqfEncodedQueryIndexPayload {
  const index = parseIndex(logicalPayload, limits);
  const digestTable = VqfDigestTable.build(
    [...index.objectIds, index.stateRoot, index.indexRoot],
    { maxEntries: limits.maxDigests, maxBytes: limits.maxTableBytes }
  );
  const stringTable = VqfStringTable.build(postingKeys(index), {
    maxEntries: limits.maxStrings,
    maxBytes: limits.maxTableBytes,
  });
  const objectOrdinals = new Map(index.objectIds.map((id, i) => [id, i]));
  const writer = new VqfByteWriter(limits.maxPhysicalBytes);
  writer.writeByte(QUERY_INDEX_CODEC_VERSION);
  writer.writeByte(0);
  writeLengthDelimited(writer, digestTable.encode());
  writeLengthDelimited(writer, stringTable.encode());
  writer.writeUVarint(index.objectIds.length);
  for (const id of index.objectIds)
    writer.writeUVarint(digestTable.ordinalOf(id));
  const kindPostingIds = writePostings(
    writer,
    index.kindPostings,
    objectOrdinals,
    stringTable,
    limits.maxPostings
  );
  const fieldPostingIds = writePostings(
    writer,
    index.fieldPostings,
    objectOrdinals,
    stringTable,
    limits.maxPostings - kindPostingIds
  );
  writer.writeUVarint(digestTable.ordinalOf(index.stateRoot));
  writer.writeUVarint(digestTable.ordinalOf(index.indexRoot));
  const bytes = writer.finish();
  return {
    bytes,
    statistics: {
      logicalBytes: logicalPayload.length,
      physicalBytes: bytes.length,
      objectCount: index.objectIds.length,
      kindKeyCount: Object.keys(index.kindPostings).length,
      fieldKeyCount: Object.keys(index.fieldPostings).length,
      postingIdCount: kindPostingIds + fieldPostingIds,
      digestCount: digestTable.count,
      stringCount: stringTable.count,
    },
  };
}

export function encodeVqfQueryIndexPayload(
  logicalPayload: Uint8Array,
  options: { limits?: VqfQueryIndexCodecLimits } = {}
): VqfEncodedQueryIndexPayload {
  if (!isPlainRecord(options)) {
    throw new TypeError(
      'VQF query-index codec options must be a plain object.'
    );
  }
  const rawLimits = ownField(options, 'limits');
  const limits = codecLimits(rawLimits as VqfQueryIndexCodecLimits | undefined);
  const snapshot = copyIntrinsicUint8Array(
    logicalPayload,
    limits.maxLogicalBytes,
    'Expected VQF logical query-index bytes.',
    'VQF logical query-index payload exceeds its limit.'
  );
  return encodeIndex(snapshot, limits);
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
        'VQF reconstructed query-index payload exceeds its limit.'
      );
  }
  return length;
}

export function decodeVqfQueryIndexPayload(
  physicalBody: Uint8Array,
  options: { limits?: VqfQueryIndexCodecLimits } = {}
): { logicalPayload: Uint8Array; statistics: VqfQueryIndexStatistics } {
  if (!isPlainRecord(options)) {
    throw new TypeError(
      'VQF query-index codec options must be a plain object.'
    );
  }
  const rawLimits = ownField(options, 'limits');
  const limits = codecLimits(rawLimits as VqfQueryIndexCodecLimits | undefined);
  const snapshot = copyIntrinsicUint8Array(
    physicalBody,
    limits.maxPhysicalBytes,
    'Expected VQF query-index body bytes.',
    'VQF buffer exceeds its byte limit.'
  );
  const reader = new VqfByteReader(snapshot, limits.maxPhysicalBytes);
  if (reader.readByte() !== QUERY_INDEX_CODEC_VERSION)
    throw new Error('Unsupported VQF query-index codec version.');
  if (reader.readByte() !== 0)
    throw new Error('Unsupported VQF query-index codec flags.');
  const digestTable = VqfDigestTable.decode(
    readLengthDelimited(reader, limits.maxTableBytes),
    { maxEntries: limits.maxDigests, maxBytes: limits.maxTableBytes }
  );
  const stringTable = VqfStringTable.decode(
    readLengthDelimited(reader, limits.maxTableBytes),
    { maxEntries: limits.maxStrings, maxBytes: limits.maxTableBytes }
  );
  const objectCount = reader.readUVarintNumber(limits.maxObjects);
  if (objectCount > reader.remaining)
    throw new Error('Truncated VQF query-index object IDs.');
  const objectIds: string[] = [];
  for (let i = 0; i < objectCount; i++) {
    const id = digestTable.digestAt(reader.readUVarintNumber());
    if (i > 0 && compareUtf8(objectIds[i - 1], id) >= 0)
      throw new Error('VQF query-index object IDs are not strictly sorted.');
    objectIds.push(id);
  }
  const postingCount = { value: 0 };
  const kindPostings = readPostings(
    reader,
    objectIds,
    stringTable,
    limits,
    postingCount
  );
  const fieldPostings = readPostings(
    reader,
    objectIds,
    stringTable,
    limits,
    postingCount
  );
  const stateRoot = digestTable.digestAt(reader.readUVarintNumber());
  const indexRoot = digestTable.digestAt(reader.readUVarintNumber());
  reader.assertFinished();
  const body = {
    fieldPostings,
    kindPostings,
    objectIds,
    stateRoot,
    version: 1 as const,
  };
  if (digestDomain('query-index', canonicalCbor(body)) !== indexRoot)
    throw new Error('VQF query-index root mismatch.');
  const reconstructed: Record<string, CborValue> = {
    fieldPostings,
    indexRoot,
    kindPostings,
    objectIds,
    stateRoot,
    version: 1,
  };
  const logicalLength = cborLength(reconstructed, limits.maxLogicalBytes);
  if (logicalLength > limits.maxLogicalBytes)
    throw new RangeError('VQF logical query-index payload exceeds its limit.');
  const logicalPayload = canonicalCbor(reconstructed);
  if (logicalPayload.length !== logicalLength)
    throw new Error('VQF query-index payload length accounting mismatch.');
  const canonical = encodeIndex(logicalPayload, limits);
  if (
    canonical.bytes.length !== snapshot.length ||
    canonical.bytes.some((byte, index) => byte !== snapshot[index])
  ) {
    throw new Error('Non-canonical VQF query-index body.');
  }
  return { logicalPayload, statistics: canonical.statistics };
}
