import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
  type CborValue,
} from '../../cbor.js';
import { hasBuiltInSlot } from '../../utils/builtin_slots.js';
import { VqfByteReader, checkBufferLimit } from './byte_reader.js';
import { VqfByteWriter } from './byte_writer.js';
import { findLowestByteOffset, VqfByteStore } from './byte_factor.js';
import { VqfDigestTable } from './digest_table.js';
import { VqfStringTable } from './string_table.js';
import {
  compareBytes,
  encodeString,
  tableLimits,
  type VqfTableLimits,
} from './table_utils.js';

const OBJECT_CODEC_VERSION = 1;
const SOURCE_SPANS_FLAG = 1;
const KNOWN_OBJECT_KEYS = new Set(['id', 'kind', 'bytes', 'meta']);

export type VqfObjectCodecOptions = {
  sourceSpans?: boolean;
  limits?: VqfObjectCodecLimits;
};

export type VqfObjectCodecLimits = VqfTableLimits & {
  maxLogicalBytes?: number;
  maxPhysicalBytes?: number;
  maxObjects?: number;
  maxDigests?: number;
  maxStrings?: number;
  maxBlobs?: number;
};

export type VqfObjectStatistics = {
  logicalBytes: number;
  physicalBytes: number;
  objectCount: number;
  digestCount: number;
  stringCount: number;
  blobCount: number;
  duplicateBlobBytesSaved: number;
  sourceSpanBytesSaved: number;
  sourceSpanCount: number;
};

export type VqfEncodedObjectPayload = {
  bytes: Uint8Array;
  statistics: VqfObjectStatistics;
};

type ParsedObject = {
  id: string;
  kind: string;
  bytes: Uint8Array;
  meta: Record<string, CborValue>;
  extra: Record<string, CborValue>;
};

type ObjectLimits = Required<
  Omit<VqfObjectCodecLimits, 'maxEntries' | 'maxBytes'>
> & { maxTableBytes: number };

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_TO_STRING = Object.prototype.toString;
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
      'VQF object Uint8Array buffer is detached or out of bounds.'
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
      'VQF object Uint8Array buffer is detached or out of bounds.'
    );
  }
}

function codecLimits(options: VqfObjectCodecLimits = {}): ObjectLimits {
  const errMsg = 'VQF object codec limits must be a plain object.';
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
  const rawMaxDigests = ownField(options, 'maxDigests', errMsg);
  const rawMaxStrings = ownField(options, 'maxStrings', errMsg);
  const rawMaxBlobs = ownField(options, 'maxBlobs', errMsg);

  const maxLogicalBytes =
    rawMaxLogicalBytes === undefined ? 512 * 1024 * 1024 : rawMaxLogicalBytes;
  const maxPhysicalBytes =
    rawMaxPhysicalBytes === undefined ? 512 * 1024 * 1024 : rawMaxPhysicalBytes;
  const maxObjects =
    rawMaxObjects === undefined ? table.maxEntries : rawMaxObjects;
  const maxDigests =
    rawMaxDigests === undefined ? table.maxEntries : rawMaxDigests;
  const maxStrings =
    rawMaxStrings === undefined ? table.maxEntries : rawMaxStrings;
  const maxBlobs = rawMaxBlobs === undefined ? table.maxEntries : rawMaxBlobs;

  if (Object.is(maxLogicalBytes, -0)) {
    throw new RangeError('Invalid VQF object codec maxLogicalBytes limit.');
  }
  if (Object.is(maxPhysicalBytes, -0)) {
    throw new RangeError('Invalid VQF object codec maxPhysicalBytes limit.');
  }
  checkBufferLimit(maxLogicalBytes as number);
  checkBufferLimit(maxPhysicalBytes as number);
  for (const [name, value] of Object.entries({
    maxObjects,
    maxDigests,
    maxStrings,
    maxBlobs,
  })) {
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      Object.is(value, -0) ||
      value > 1_000_000
    ) {
      throw new RangeError(`Invalid VQF object codec ${name} limit.`);
    }
  }
  return {
    maxLogicalBytes: maxLogicalBytes as number,
    maxPhysicalBytes: maxPhysicalBytes as number,
    maxObjects: maxObjects as number,
    maxDigests: maxDigests as number,
    maxStrings: maxStrings as number,
    maxBlobs: maxBlobs as number,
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

function parseObjects(
  logicalPayload: Uint8Array,
  limits: ObjectLimits
): ParsedObject[] {
  if (logicalPayload.length > limits.maxLogicalBytes) {
    throw new RangeError('VQF logical object payload exceeds its limit.');
  }
  const value = decodeCanonicalCbor(logicalPayload);
  if (!Array.isArray(value)) throw new Error('Invalid VQF object payload.');
  if (value.length > limits.maxObjects) {
    throw new RangeError('VQF object count exceeds its limit.');
  }
  return value.map((entry) => {
    const record = asRecord(entry, 'object record');
    const id = record.id;
    const kind = record.kind;
    const bytes = record.bytes;
    const meta = asRecord(record.meta, 'object metadata');
    if (typeof id !== 'string' || typeof kind !== 'string') {
      throw new Error('Invalid VQF object identity fields.');
    }
    if (!(bytes instanceof Uint8Array)) {
      throw new Error('Invalid VQF object bytes.');
    }
    // Reuse the digest table's strict canonical digest validation.
    VqfDigestTable.build([id], {
      maxEntries: 1,
      maxBytes: limits.maxTableBytes,
    });
    if (
      digestDomain(
        'object',
        canonicalCbor({ kind, bytes, meta } as CborValue)
      ) !== id
    ) {
      throw new Error('VQF object identity mismatch.');
    }
    const extra = Object.fromEntries(
      Object.entries(record).filter(([key]) => !KNOWN_OBJECT_KEYS.has(key))
    );
    return { id, kind, bytes, meta, extra };
  });
}

function sourceBytesById(objects: ParsedObject[]): Map<string, Uint8Array> {
  const sources = new Map<string, Uint8Array | null>();
  for (const object of objects) {
    if (object.kind !== 'source') continue;
    const existing = sources.get(object.id);
    if (existing === undefined) sources.set(object.id, object.bytes);
    else if (existing === null || compareBytes(existing, object.bytes) !== 0)
      sources.set(object.id, null);
  }
  return new Map(
    [...sources].filter(
      (entry): entry is [string, Uint8Array] => entry[1] !== null
    )
  );
}

function chooseSpans(
  objects: ParsedObject[],
  enabled: boolean
): Array<{ sourceId: string; offset: number; length: number } | undefined> {
  const sources = sourceBytesById(objects);
  return objects.map((object) => {
    if (!enabled || object.kind !== 'chunk') return undefined;
    const sourceId = object.meta.sourceObject;
    if (typeof sourceId !== 'string') return undefined;
    const source = sources.get(sourceId);
    if (!source) return undefined;
    const offset = findLowestByteOffset(source, object.bytes);
    return offset === undefined
      ? undefined
      : { sourceId, offset, length: object.bytes.length };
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

function encodeObjects(
  logicalPayload: Uint8Array,
  useSourceSpans: boolean,
  limits: ObjectLimits,
  selectedSpans?: boolean[]
): VqfEncodedObjectPayload {
  const objects = parseObjects(logicalPayload, limits);
  const eligibleSpans = chooseSpans(objects, useSourceSpans);
  if (useSourceSpans && selectedSpans === undefined) {
    let selection = objects.map(() => false);
    let best = encodeObjects(logicalPayload, true, limits, selection);
    const groups: number[][] = [];
    for (let i = 0; i < objects.length; i++) {
      if (!eligibleSpans[i]) continue;
      const group = groups.find(
        (indices) =>
          compareBytes(objects[indices[0]].bytes, objects[i].bytes) === 0
      );
      if (group) group.push(i);
      else groups.push([i]);
    }
    for (const group of groups) {
      const trialSelection = [...selection];
      for (const index of group) trialSelection[index] = true;
      const trial = encodeObjects(logicalPayload, true, limits, trialSelection);
      if (trial.bytes.length < best.bytes.length) {
        selection = trialSelection;
        best = trial;
      }
    }
    return best;
  }
  const spans = eligibleSpans.map((span, index) =>
    selectedSpans?.[index] ? span : undefined
  );
  const storedObjects: number[] = [];
  const storedInputIndex = new Map<number, number>();
  for (let i = 0; i < objects.length; i++) {
    if (spans[i]) continue;
    storedInputIndex.set(i, storedObjects.length);
    storedObjects.push(i);
  }
  const blobs = VqfByteStore.build(
    storedObjects.map((index) => objects[index].bytes),
    { maxEntries: limits.maxBlobs, maxBytes: limits.maxLogicalBytes }
  );
  const blobOrdinals = blobs.ordinals;
  const sourceBlobOrdinals = new Map<string, number>();
  for (let i = 0; i < objects.length; i++) {
    if (objects[i].kind !== 'source') continue;
    const inputIndex = storedInputIndex.get(i);
    if (inputIndex === undefined)
      throw new Error('VQF source blob is missing.');
    const ordinal = blobOrdinals[inputIndex];
    const prior = sourceBlobOrdinals.get(objects[i].id);
    if (prior === undefined) sourceBlobOrdinals.set(objects[i].id, ordinal);
    else if (prior !== ordinal) sourceBlobOrdinals.delete(objects[i].id);
  }
  const digestTable = VqfDigestTable.build(
    objects.map((object) => object.id),
    { maxEntries: limits.maxDigests, maxBytes: limits.maxTableBytes }
  );
  const stringTable = VqfStringTable.build(
    objects.map((object) => object.kind),
    { maxEntries: limits.maxStrings, maxBytes: limits.maxTableBytes }
  );
  const writer = new VqfByteWriter(limits.maxPhysicalBytes);
  writer.writeByte(OBJECT_CODEC_VERSION);
  writer.writeByte(useSourceSpans ? SOURCE_SPANS_FLAG : 0);
  writeLengthDelimited(writer, digestTable.encode());
  writeLengthDelimited(writer, stringTable.encode());
  writer.writeUVarint(blobs.count);
  for (let ordinal = 0; ordinal < blobs.count; ordinal++) {
    writeLengthDelimited(writer, blobs.blobAt(ordinal));
  }
  writer.writeUVarint(objects.length);
  let sourceSpanBytesSaved = 0;
  let sourceSpanCount = 0;
  for (let i = 0; i < objects.length; i++) {
    const object = objects[i];
    writer.writeUVarint(digestTable.ordinalOf(object.id));
    stringTable.writeValue(object.kind, writer);
    const span = spans[i];
    if (span) {
      const sourceOrdinal = sourceBlobOrdinals.get(span.sourceId);
      if (sourceOrdinal === undefined)
        throw new Error('VQF source span has no unambiguous source blob.');
      writer.writeByte(1);
      writer.writeUVarint(sourceOrdinal);
      writer.writeUVarint(span.offset);
      writer.writeUVarint(span.length);
      sourceSpanBytesSaved += span.length;
      sourceSpanCount++;
    } else {
      writer.writeByte(0);
      writer.writeUVarint(blobOrdinals[storedInputIndex.get(i)!]);
    }
    writeLengthDelimited(writer, canonicalCbor(object.meta));
    writeLengthDelimited(writer, canonicalCbor(object.extra));
  }
  const bytes = writer.finish();
  return {
    bytes,
    statistics: {
      logicalBytes: logicalPayload.length,
      physicalBytes: bytes.length,
      objectCount: objects.length,
      digestCount: digestTable.count,
      stringCount: stringTable.count,
      blobCount: blobs.count,
      duplicateBlobBytesSaved: blobs.duplicateBlobBytesSaved,
      sourceSpanBytesSaved,
      sourceSpanCount,
    },
  };
}

export function encodeVqfObjectPayload(
  logicalPayload: Uint8Array,
  options: VqfObjectCodecOptions = {}
): VqfEncodedObjectPayload {
  const errMsg = 'VQF object codec options must be a plain object.';
  if (!isPlainRecord(options)) {
    throw new TypeError(errMsg);
  }
  const rawLimits = ownField(options, 'limits', errMsg);
  const rawSourceSpans = ownField(options, 'sourceSpans', errMsg);
  if (rawSourceSpans !== undefined && typeof rawSourceSpans !== 'boolean') {
    throw new TypeError(
      'VQF object codec sourceSpans option must be a boolean.'
    );
  }
  const limits = codecLimits(rawLimits as VqfObjectCodecLimits | undefined);
  const snapshot = copyIntrinsicUint8Array(
    logicalPayload,
    limits.maxLogicalBytes,
    'Expected VQF logical object bytes.',
    'VQF logical object payload exceeds its limit.'
  );
  return encodeObjects(snapshot, rawSourceSpans === true, limits);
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
        'VQF reconstructed object payload exceeds its limit.'
      );
  }
  return length;
}

export function decodeVqfObjectPayload(
  physicalBody: Uint8Array,
  options: { limits?: VqfObjectCodecLimits } = {}
): { logicalPayload: Uint8Array; statistics: VqfObjectStatistics } {
  const errMsg = 'VQF object codec options must be a plain object.';
  if (!isPlainRecord(options)) {
    throw new TypeError(errMsg);
  }
  const rawLimits = ownField(options, 'limits', errMsg);
  const limits = codecLimits(rawLimits as VqfObjectCodecLimits | undefined);
  const snapshot = copyIntrinsicUint8Array(
    physicalBody,
    limits.maxPhysicalBytes,
    'Expected VQF object body bytes.',
    'VQF buffer exceeds its byte limit.'
  );
  const reader = new VqfByteReader(snapshot, limits.maxPhysicalBytes);
  if (reader.readByte() !== OBJECT_CODEC_VERSION)
    throw new Error('Unsupported VQF object codec version.');
  const flags = reader.readByte();
  if ((flags & ~SOURCE_SPANS_FLAG) !== 0)
    throw new Error('Unsupported VQF object codec flags.');
  const useSourceSpans = (flags & SOURCE_SPANS_FLAG) !== 0;
  const digestTable = VqfDigestTable.decode(
    readLengthDelimited(reader, limits.maxTableBytes),
    { maxEntries: limits.maxDigests, maxBytes: limits.maxTableBytes }
  );
  const stringTable = VqfStringTable.decode(
    readLengthDelimited(reader, limits.maxTableBytes),
    { maxEntries: limits.maxStrings, maxBytes: limits.maxTableBytes }
  );
  const blobCount = reader.readUVarintNumber(limits.maxBlobs);
  if (blobCount > reader.remaining)
    throw new Error('Truncated VQF object blob table.');
  const blobs: Uint8Array[] = [];
  let blobBytes = 0;
  for (let i = 0; i < blobCount; i++) {
    const blob = readLengthDelimited(
      reader,
      limits.maxLogicalBytes - blobBytes
    );
    blobBytes += blob.length;
    if (i > 0 && compareBytes(blobs[i - 1], blob) >= 0)
      throw new Error('VQF object blobs are not strictly sorted.');
    blobs.push(blob);
  }
  const objectCount = reader.readUVarintNumber(limits.maxObjects);
  if (objectCount > reader.remaining)
    throw new Error('Truncated VQF object records.');
  const records: Record<string, CborValue>[] = [];
  let sourceSpanBytesSaved = 0;
  let sourceSpanCount = 0;
  for (let i = 0; i < objectCount; i++) {
    const id = digestTable.digestAt(reader.readUVarintNumber());
    const kind = stringTable.readValue(reader);
    const mode = reader.readByte();
    let bytes: Uint8Array;
    if (mode === 0) {
      const ordinal = reader.readUVarintNumber();
      if (ordinal >= blobs.length)
        throw new RangeError('Invalid VQF object blob ordinal.');
      bytes = blobs[ordinal];
    } else if (mode === 1 && useSourceSpans) {
      const ordinal = reader.readUVarintNumber();
      if (ordinal >= blobs.length)
        throw new RangeError('Invalid VQF source blob ordinal.');
      const source = blobs[ordinal];
      const offset = reader.readUVarintNumber(source.length);
      const length = reader.readUVarintNumber(source.length - offset);
      bytes = source.slice(offset, offset + length);
      sourceSpanBytesSaved += length;
      sourceSpanCount++;
    } else {
      throw new Error('Invalid VQF object byte mode.');
    }
    const metaBytes = readLengthDelimited(reader, limits.maxLogicalBytes);
    const extraBytes = readLengthDelimited(reader, limits.maxLogicalBytes);
    const meta = asRecord(decodeCanonicalCbor(metaBytes), 'object metadata');
    const extra = asRecord(
      decodeCanonicalCbor(extraBytes),
      'object extensions'
    );
    if (Object.keys(extra).some((key) => KNOWN_OBJECT_KEYS.has(key)))
      throw new Error('VQF object extensions contain a reserved key.');
    const record = { ...extra, id, kind, bytes, meta } as Record<
      string,
      CborValue
    >;
    if (
      digestDomain(
        'object',
        canonicalCbor({ kind, bytes, meta } as CborValue)
      ) !== id
    ) {
      throw new Error('VQF object identity mismatch.');
    }
    records.push(record);
  }
  reader.assertFinished();
  const logicalLength = cborLength(records, limits.maxLogicalBytes);
  if (logicalLength > limits.maxLogicalBytes)
    throw new RangeError('VQF reconstructed object payload exceeds its limit.');
  const logicalPayload = canonicalCbor(records);
  if (logicalPayload.length !== logicalLength)
    throw new Error('VQF object payload length calculation mismatch.');
  const canonical = encodeObjects(logicalPayload, useSourceSpans, limits);
  if (compareBytes(canonical.bytes, snapshot) !== 0)
    throw new Error('Non-canonical VQF object encoding.');
  return {
    logicalPayload,
    statistics: {
      ...canonical.statistics,
      sourceSpanBytesSaved,
      sourceSpanCount,
    },
  };
}
