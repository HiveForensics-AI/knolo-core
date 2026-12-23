import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  type CborValue,
} from '../../cbor.js';
import {
  MAX_VQF_BUFFER_BYTES,
  VqfByteReader,
  checkBufferLimit,
} from './byte_reader.js';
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
  varintSize,
  type VqfTableLimits,
} from './table_utils.js';

const QUERY_INDEX_CODEC_VERSION = 1;

const NOOP = (): void => {};
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJECT_TO_STRING = Object.prototype.toString;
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
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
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
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const SENTINEL_TARGET = {};

function hasOwn(obj: object, key: PropertyKey): boolean {
  return HAS_OWN.call(obj, key);
}

function setOwn<T>(obj: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(obj, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function isArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasErrorBrand(value: object): boolean {
  try {
    if (typeof ERROR_IS_ERROR === 'function') {
      return ERROR_IS_ERROR(value);
    }
    if (hasOwn(value, Symbol.toStringTag)) return false;
    const proto = Object.getPrototypeOf(value);
    if (
      proto !== null &&
      proto !== Object.prototype &&
      Symbol.toStringTag in value
    ) {
      return false;
    }
    return OBJECT_TO_STRING.call(value) === '[object Error]';
  } catch {
    return true;
  }
}

function hasExoticBrand(value: object): boolean {
  try {
    if (hasOwn(value, Symbol.toStringTag)) return true;
  } catch {
    return true;
  }
  if (hasErrorBrand(value)) return true;
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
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
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REGEXP_EXEC.call(value, '');
    return true;
  } catch {
    /* not RegExp */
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
  try {
    BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Boolean */
  }
  try {
    NUMBER_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Number */
  }
  try {
    STRING_VALUE_OF.call(value);
    return true;
  } catch {
    /* not String */
  }
  try {
    SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {
    /* not Symbol */
  }
  if (BIGINT_VALUE_OF) {
    try {
      BIGINT_VALUE_OF.call(value);
      return true;
    } catch {
      /* not BigInt */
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
      FINALIZATION_REGISTRY_UNREGISTER.call(value, SENTINEL_TARGET);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function readOwnOption(record: Record<string, unknown>, key: string): unknown {
  return hasOwn(record, key) ? record[key] : undefined;
}

function snapshotUint8Array(
  value: unknown,
  invalidMessage: string,
  maxBytes: number,
  limitMessage: string
): Uint8Array {
  if (!ArrayBuffer.isView(value)) {
    throw new Error(invalidMessage);
  }
  let tag: unknown;
  try {
    tag = TYPED_ARRAY_TAG ? TYPED_ARRAY_TAG.call(value) : undefined;
  } catch {
    throw new Error(invalidMessage);
  }
  if (tag !== 'Uint8Array') {
    throw new Error(invalidMessage);
  }
  let buffer: ArrayBufferLike;
  let byteOffset: number;
  let byteLength: number;
  try {
    buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (TYPED_ARRAY_BYTE_OFFSET.call(value) as number)
      : (value as Uint8Array).byteOffset;
    byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (TYPED_ARRAY_BYTE_LENGTH.call(value) as number)
      : (value as Uint8Array).byteLength;
    if (ARRAY_BUFFER_DETACHED) {
      try {
        if (ARRAY_BUFFER_DETACHED.call(buffer) === true) {
          throw new Error(invalidMessage);
        }
      } catch (err) {
        if (err instanceof Error && err.message === invalidMessage) {
          throw err;
        }
        /* SharedArrayBuffer has no ArrayBuffer detached slot */
      }
    }
  } catch {
    throw new Error(invalidMessage);
  }
  if (byteLength > maxBytes) {
    throw new RangeError(limitMessage);
  }
  let view: Uint8Array;
  try {
    view = new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new Error(invalidMessage);
  }
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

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

function checkNonNegativeSafeInt(
  value: unknown,
  maximum: number,
  message: string
): number {
  if (
    typeof value !== 'number' ||
    Object.is(value, -0) ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > maximum
  ) {
    throw new RangeError(message);
  }
  return value;
}

function parseCodecOptions(options: unknown): IndexLimits {
  if (options === undefined) {
    return codecLimits(undefined);
  }
  if (!isPlainRecord(options)) {
    throw new TypeError(
      'VQF query-index codec options must be a plain object.'
    );
  }
  const rawLimits = readOwnOption(options, 'limits');
  if (rawLimits === undefined) {
    return codecLimits(undefined);
  }
  if (!isPlainRecord(rawLimits)) {
    throw new TypeError('VQF query-index codec limits must be a plain object.');
  }
  return codecLimits(rawLimits);
}

function codecLimits(
  rawLimits: Record<string, unknown> | undefined
): IndexLimits {
  const rawMaxEntries = rawLimits
    ? readOwnOption(rawLimits, 'maxEntries')
    : undefined;
  const rawMaxBytes = rawLimits
    ? readOwnOption(rawLimits, 'maxBytes')
    : undefined;
  const maxEntries = checkNonNegativeSafeInt(
    rawMaxEntries ?? 1_000_000,
    1_000_000,
    'Invalid VQF table entry limit.'
  );
  const maxTableBytes = checkNonNegativeSafeInt(
    rawMaxBytes ?? 64 * 1024 * 1024,
    MAX_VQF_BUFFER_BYTES,
    'Invalid VQF byte buffer limit.'
  );
  checkBufferLimit(maxTableBytes);

  const rawMaxLogicalBytes = rawLimits
    ? readOwnOption(rawLimits, 'maxLogicalBytes')
    : undefined;
  const rawMaxPhysicalBytes = rawLimits
    ? readOwnOption(rawLimits, 'maxPhysicalBytes')
    : undefined;
  const maxLogicalBytes = checkNonNegativeSafeInt(
    rawMaxLogicalBytes ?? MAX_VQF_BUFFER_BYTES,
    MAX_VQF_BUFFER_BYTES,
    'Invalid VQF byte buffer limit.'
  );
  const maxPhysicalBytes = checkNonNegativeSafeInt(
    rawMaxPhysicalBytes ?? MAX_VQF_BUFFER_BYTES,
    MAX_VQF_BUFFER_BYTES,
    'Invalid VQF byte buffer limit.'
  );
  checkBufferLimit(maxLogicalBytes);
  checkBufferLimit(maxPhysicalBytes);

  const countSpecs: Array<
    [
      keyof Omit<
        IndexLimits,
        'maxLogicalBytes' | 'maxPhysicalBytes' | 'maxTableBytes'
      >,
      unknown,
    ]
  > = [
    [
      'maxObjects',
      rawLimits ? readOwnOption(rawLimits, 'maxObjects') : undefined,
    ],
    [
      'maxPostings',
      rawLimits ? readOwnOption(rawLimits, 'maxPostings') : undefined,
    ],
    ['maxKeys', rawLimits ? readOwnOption(rawLimits, 'maxKeys') : undefined],
    [
      'maxDigests',
      rawLimits ? readOwnOption(rawLimits, 'maxDigests') : undefined,
    ],
    [
      'maxStrings',
      rawLimits ? readOwnOption(rawLimits, 'maxStrings') : undefined,
    ],
  ];
  const resolved: Record<string, number> = {};
  for (const [name, rawVal] of countSpecs) {
    resolved[name] = checkNonNegativeSafeInt(
      rawVal ?? maxEntries,
      1_000_000,
      `Invalid VQF query-index codec ${name} limit.`
    );
  }
  void varintSize;
  return {
    maxLogicalBytes,
    maxPhysicalBytes,
    maxObjects: resolved.maxObjects,
    maxPostings: resolved.maxPostings,
    maxKeys: resolved.maxKeys,
    maxDigests: resolved.maxDigests,
    maxStrings: resolved.maxStrings,
    maxTableBytes,
  };
}

function asRecord(
  value: CborValue | undefined,
  label: string
): Record<string, CborValue> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value instanceof Uint8Array
  ) {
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
    const entry = Object.getOwnPropertyDescriptor(record, key)?.value as
      CborValue | undefined;
    const ids = asSortedDigests(
      entry,
      objectIds,
      `${label} postings`,
      limits.maxPostings - postingCount.value
    );
    postingCount.value += ids.length;
    if (postingCount.value > limits.maxPostings)
      throw new RangeError('VQF query-index postings exceed their limit.');
    setOwn(out, key, ids);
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
  const version = hasOwn(record, 'version') ? record.version : undefined;
  if (version !== 1 && version !== 1n)
    throw new Error('Unsupported VQF query-index version.');
  const stateRoot = asDigest(
    hasOwn(record, 'stateRoot') ? record.stateRoot : undefined,
    'state root'
  );
  const objectIds = asSortedDigests(
    hasOwn(record, 'objectIds') ? record.objectIds : undefined,
    undefined,
    'query-index object IDs',
    limits.maxObjects
  );
  const allowed = new Set(objectIds);
  const postingCount = { value: 0 };
  const kindPostings = asPostings(
    hasOwn(record, 'kindPostings') ? record.kindPostings : undefined,
    allowed,
    'kind postings',
    limits,
    postingCount
  );
  const fieldPostings = asPostings(
    hasOwn(record, 'fieldPostings') ? record.fieldPostings : undefined,
    allowed,
    'field postings',
    limits,
    postingCount
  );
  const indexRoot = asDigest(
    hasOwn(record, 'indexRoot') ? record.indexRoot : undefined,
    'index root'
  );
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
    const list =
      (Object.getOwnPropertyDescriptor(postings, key)?.value as
        string[] | undefined) ?? [];
    const ordinals = list.map((id) => {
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
    setOwn(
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
  options?: { limits?: VqfQueryIndexCodecLimits }
): VqfEncodedQueryIndexPayload {
  const limits = parseCodecOptions(options);
  const snapshot = snapshotUint8Array(
    logicalPayload,
    'Expected VQF logical query-index bytes.',
    limits.maxLogicalBytes,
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
  options?: { limits?: VqfQueryIndexCodecLimits }
): { logicalPayload: Uint8Array; statistics: VqfQueryIndexStatistics } {
  const limits = parseCodecOptions(options);
  const snapshot = snapshotUint8Array(
    physicalBody,
    'Expected VQF query-index body bytes.',
    limits.maxPhysicalBytes,
    'VQF input exceeds the byte buffer limit.'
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
