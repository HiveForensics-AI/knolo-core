import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  type CborValue,
} from '../../cbor.js';
import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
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
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_DEFINE_PROPERTY = Object.defineProperty;
const OBJ_CREATE = Object.create;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;

const ARRAY_BUFFER_DETACHED = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'detached'
)?.get;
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
const TYPED_ARRAY_COPY_WITHIN = TYPED_ARRAY_PROTO.copyWithin;
const UINT8_SET = Uint8Array.prototype.set;

function globalGetter(
  ctorName: string,
  prop: string
): (() => unknown) | undefined {
  try {
    const ctor = (globalThis as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
    const get = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ctor.prototype, prop)?.get;
    return typeof get === 'function' ? get : undefined;
  } catch {
    return undefined;
  }
}

function globalMethod(
  ctorName: string,
  prop: string
): (() => unknown) | undefined {
  try {
    const ctor = (globalThis as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
    const fn = (ctor.prototype as Record<string, unknown>)[prop];
    return typeof fn === 'function' ? (fn as () => unknown) : undefined;
  } catch {
    return undefined;
  }
}

function intlMethod(
  ctorName: string,
  prop: string
): (() => unknown) | undefined {
  try {
    const intl = (globalThis as Record<string, unknown>).Intl as
      Record<string, unknown> | undefined;
    const ctor = intl?.[ctorName];
    if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
    const fn = (ctor.prototype as Record<string, unknown>)[prop];
    return typeof fn === 'function' ? (fn as () => unknown) : undefined;
  } catch {
    return undefined;
  }
}

function intlGetter(
  ctorName: string,
  prop: string
): (() => unknown) | undefined {
  try {
    const intl = (globalThis as Record<string, unknown>).Intl as
      Record<string, unknown> | undefined;
    const ctor = intl?.[ctorName];
    if (typeof ctor !== 'function' || !ctor.prototype) return undefined;
    const get = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ctor.prototype, prop)?.get;
    return typeof get === 'function' ? get : undefined;
  } catch {
    return undefined;
  }
}

function collectHostBrandSymbols(): ReadonlyArray<symbol> {
  const syms = new Set<symbol>();
  const g = globalThis as Record<string, unknown>;
  const factories: Array<() => unknown> = [
    () =>
      typeof g.EventTarget === 'function'
        ? new (g.EventTarget as new () => object)()
        : null,
    () =>
      typeof g.Headers === 'function'
        ? new (g.Headers as new () => object)()
        : null,
    () =>
      typeof g.FormData === 'function'
        ? new (g.FormData as new () => object)()
        : null,
    () =>
      typeof g.Response === 'function'
        ? new (g.Response as new () => object)()
        : null,
    () =>
      typeof g.Request === 'function'
        ? new (g.Request as new (u: string) => object)(
            'https://example.invalid'
          )
        : null,
  ];
  for (const mk of factories) {
    try {
      const sample = mk();
      if (sample && typeof sample === 'object') {
        for (const sym of OBJ_GET_OWN_PROPERTY_SYMBOLS(sample)) {
          syms.add(sym);
        }
      }
    } catch {
      // Host constructor unavailable.
    }
  }
  return [...syms];
}

function collectProtoSymbolGetters(
  ctorName: string
): ReadonlyArray<() => unknown> {
  const getters: Array<() => unknown> = [];
  try {
    const ctor = (globalThis as Record<string, unknown>)[ctorName];
    if (typeof ctor === 'function' && ctor.prototype) {
      for (const sym of OBJ_GET_OWN_PROPERTY_SYMBOLS(ctor.prototype)) {
        const get = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ctor.prototype, sym)?.get;
        if (typeof get === 'function') getters.push(get);
      }
    }
  } catch {
    // Ignore unavailable prototype.
  }
  return getters;
}

const HOST_BRAND_SYMBOLS = collectHostBrandSymbols();

const MAP_ITERATOR_NEXT = OBJ_GET_PROTOTYPE_OF(new Map().entries())?.next;
const SET_ITERATOR_NEXT = OBJ_GET_PROTOTYPE_OF(new Set().values())?.next;
const GENERATOR_RETURN = OBJ_GET_PROTOTYPE_OF((function* () {})())?.return;
const ARRAY_ITERATOR_NEXT = OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]())?.next;
const STRING_ITERATOR_NEXT = OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]())?.next;
const REGEXP_STRING_ITERATOR_NEXT = OBJ_GET_PROTOTYPE_OF(
  'a'.matchAll(/a/g)
)?.next;

const WEB_PROBES: ReadonlyArray<() => unknown> = [
  globalGetter('URL', 'href'),
  globalMethod('URLSearchParams', 'toString'),
  globalGetter('AbortSignal', 'aborted'),
  globalGetter('AbortController', 'signal'),
  globalGetter('Blob', 'size'),
  globalGetter('TextEncoder', 'encoding'),
  globalGetter('TextDecoder', 'encoding'),
  globalGetter('DOMException', 'name'),
  globalGetter('Event', 'type'),
  globalGetter('ReadableStream', 'locked'),
  globalGetter('WritableStream', 'locked'),
  globalGetter('TransformStream', 'readable'),
  ...collectProtoSymbolGetters('Headers'),
  intlMethod('Collator', 'resolvedOptions'),
  intlMethod('DateTimeFormat', 'resolvedOptions'),
  intlMethod('NumberFormat', 'resolvedOptions'),
  intlMethod('PluralRules', 'resolvedOptions'),
  intlMethod('RelativeTimeFormat', 'resolvedOptions'),
  intlMethod('ListFormat', 'resolvedOptions'),
  intlMethod('Segmenter', 'resolvedOptions'),
  intlMethod('DisplayNames', 'resolvedOptions'),
  intlGetter('Locale', 'baseName'),
  ARRAY_ITERATOR_NEXT,
  STRING_ITERATOR_NEXT,
  REGEXP_STRING_ITERATOR_NEXT,
].filter((fn): fn is () => unknown => typeof fn === 'function');

const FALLBACK_JS_PROBES: ReadonlyArray<() => unknown> = [
  MAP_ITERATOR_NEXT,
  SET_ITERATOR_NEXT,
  GENERATOR_RETURN,
].filter((fn): fn is () => unknown => typeof fn === 'function');

const WEB_SLOT_CLEARED = new WeakSet<object>();

interface NodeUtilExtraTypes {
  isNativeError?: (v: unknown) => boolean;
  isGeneratorObject?: (v: unknown) => boolean;
  isMapIterator?: (v: unknown) => boolean;
  isSetIterator?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
  isExternal?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isKeyObject?: (v: unknown) => boolean;
  isCryptoKey?: (v: unknown) => boolean;
  isProxy?: (v: unknown) => boolean;
}

const NODE_UTIL_TYPES: NodeUtilExtraTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => NodeUtilExtraTypes | undefined;
        };
      }
    ).process;
    return typeof proc?.getBuiltinModule === 'function'
      ? proc.getBuiltinModule('node:util/types')
      : undefined;
  } catch {
    return undefined;
  }
})();

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function ownField(
  value: Record<string, unknown>,
  key: string,
  errorMessage: string
): unknown {
  try {
    return hasOwn(value, key) ? value[key] : undefined;
  } catch {
    throw new TypeError(errorMessage);
  }
}

function setOwnData<T>(obj: Record<string, T>, key: string, value: T): void {
  const descriptor = OBJ_CREATE(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.enumerable = true;
  descriptor.writable = true;
  descriptor.configurable = true;
  OBJ_DEFINE_PROPERTY(obj, key, descriptor);
}

function hasExtraWebOrHostBrand(value: object): boolean {
  if (NODE_UTIL_TYPES) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value) ||
        NODE_UTIL_TYPES.isKeyObject?.(value) ||
        NODE_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
    } catch {
      return true;
    }
  }
  for (const sym of HOST_BRAND_SYMBOLS) {
    try {
      if (hasOwn(value, sym)) return true;
    } catch {
      return true;
    }
  }
  let canCache = false;
  try {
    canCache =
      typeof NODE_UTIL_TYPES?.isProxy === 'function' &&
      !NODE_UTIL_TYPES.isProxy(value);
  } catch {
    canCache = false;
  }
  if (canCache && REFLECT_APPLY(WEAK_SET_HAS, WEB_SLOT_CLEARED, [value])) {
    return false;
  }
  let savedLimit: unknown;
  let canRestore = false;
  try {
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(Error, 'stackTraceLimit');
    if (desc && desc.writable && hasOwn(desc, 'value')) {
      savedLimit = desc.value;
      (Error as { stackTraceLimit?: unknown }).stackTraceLimit = 0;
      canRestore = true;
    }
  } catch {
    canRestore = false;
  }
  try {
    if (!NODE_UTIL_TYPES) {
      for (const fn of FALLBACK_JS_PROBES) {
        try {
          REFLECT_APPLY(fn, value, []);
          return true;
        } catch {
          // Not this iterator/generator built-in.
        }
      }
    }
    for (const fn of WEB_PROBES) {
      try {
        REFLECT_APPLY(fn, value, []);
        return true;
      } catch {
        // Not this Web API or iterator built-in.
      }
    }
  } finally {
    if (canRestore) {
      try {
        (Error as { stackTraceLimit?: unknown }).stackTraceLimit = savedLimit;
      } catch {
        // Ignore if non-writable.
      }
    }
  }
  if (canCache) {
    try {
      REFLECT_APPLY(WEAK_SET_ADD, WEB_SLOT_CLEARED, [value]);
    } catch {
      // Ignore cache failure.
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (proto !== null && hasOwn(proto, Symbol.toStringTag)) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasBuiltInSlot(value)) return false;
    return !hasExtraWebOrHostBrand(value);
  } catch {
    return false;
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
  let buffer: ArrayBufferLike;
  let byteOffset: number;
  let byteLength: number;
  try {
    buffer = REFLECT_APPLY(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike;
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
      REFLECT_APPLY(TYPED_ARRAY_COPY_WITHIN, value, [0, 0, 0]);
    }
    byteOffset = REFLECT_APPLY(TYPED_ARRAY_BYTE_OFFSET, value, []) as number;
    byteLength = REFLECT_APPLY(TYPED_ARRAY_BYTE_LENGTH, value, []) as number;
  } catch {
    throw new TypeError(
      'VQF query-index Uint8Array buffer is detached or out of bounds.'
    );
  }
  if (byteLength > maxBytes) {
    throw new RangeError(limitMessage);
  }
  try {
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const out = new Uint8Array(byteLength);
    REFLECT_APPLY(UINT8_SET, out, [view]);
    return out;
  } catch {
    throw new TypeError(
      'VQF query-index Uint8Array buffer is detached or out of bounds.'
    );
  }
}

function codecLimits(options: VqfQueryIndexCodecLimits = {}): IndexLimits {
  const errMsg = 'VQF query-index codec limits must be a plain object.';
  if (!isPlainRecord(options)) {
    throw new TypeError(errMsg);
  }
  const rawMaxEntries = ownField(options, 'maxEntries', errMsg);
  const rawMaxBytes = ownField(options, 'maxBytes', errMsg);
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
  const rawMaxLogicalBytes = ownField(options, 'maxLogicalBytes', errMsg);
  const rawMaxPhysicalBytes = ownField(options, 'maxPhysicalBytes', errMsg);
  const rawMaxObjects = ownField(options, 'maxObjects', errMsg);
  const rawMaxPostings = ownField(options, 'maxPostings', errMsg);
  const rawMaxKeys = ownField(options, 'maxKeys', errMsg);
  const rawMaxDigests = ownField(options, 'maxDigests', errMsg);
  const rawMaxStrings = ownField(options, 'maxStrings', errMsg);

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
  const errMsg = 'VQF query-index codec options must be a plain object.';
  if (!isPlainRecord(options)) {
    throw new TypeError(errMsg);
  }
  const rawLimits = ownField(options, 'limits', errMsg);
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
  const errMsg = 'VQF query-index codec options must be a plain object.';
  if (!isPlainRecord(options)) {
    throw new TypeError(errMsg);
  }
  const rawLimits = ownField(options, 'limits', errMsg);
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
