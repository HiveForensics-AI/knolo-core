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
      'VQF event Uint8Array buffer is detached or out of bounds.'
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
      'VQF event Uint8Array buffer is detached or out of bounds.'
    );
  }
}

function codecLimits(options: VqfEventCodecLimits = {}): EventLimits {
  const errMsg = 'VQF event codec limits must be a plain object.';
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
  const rawMaxEvents = ownField(options, 'maxEvents', errMsg);
  const rawMaxParents = ownField(options, 'maxParents', errMsg);
  const rawMaxDigests = ownField(options, 'maxDigests', errMsg);
  const rawMaxStrings = ownField(options, 'maxStrings', errMsg);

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
  const errMsg = 'VQF event codec options must be a plain object.';
  if (!isPlainRecord(options)) {
    throw new TypeError(errMsg);
  }
  const rawLimits = ownField(options, 'limits', errMsg);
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
  const errMsg = 'VQF event codec options must be a plain object.';
  if (!isPlainRecord(options)) {
    throw new TypeError(errMsg);
  }
  const rawLimits = ownField(options, 'limits', errMsg);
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
