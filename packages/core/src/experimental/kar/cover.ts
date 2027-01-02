import { digest } from './canonicalize.js';
import type { Admission } from './closure.js';
import {
  FRONTIERS,
  PROFILES,
  type CoveragePair,
  type Decision,
  type EvidenceChoice,
  type Frontier,
  type Plan,
  type Profile,
  type Rational,
  type Status,
} from './types.js';

const NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const OBJECT_IS = Object.is;
const MAP_GET = Map.prototype.get;
const FRONTIER_SET: ReadonlySet<string> = new Set<string>(FRONTIERS);
const PROFILE_SET: ReadonlySet<string> = new Set<string>(PROFILES);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MAX_COVER_ARRAY_LEN = 100_000;

type NodeUtilTypes = {
  isNativeError?: (value: unknown) => boolean;
  isDate?: (value: unknown) => boolean;
  isMap?: (value: unknown) => boolean;
  isSet?: (value: unknown) => boolean;
  isWeakMap?: (value: unknown) => boolean;
  isWeakSet?: (value: unknown) => boolean;
  isPromise?: (value: unknown) => boolean;
  isRegExp?: (value: unknown) => boolean;
  isAnyArrayBuffer?: (value: unknown) => boolean;
  isArrayBufferView?: (value: unknown) => boolean;
  isBoxedPrimitive?: (value: unknown) => boolean;
  isArgumentsObject?: (value: unknown) => boolean;
  isMapIterator?: (value: unknown) => boolean;
  isSetIterator?: (value: unknown) => boolean;
  isGeneratorObject?: (value: unknown) => boolean;
  isAsyncFunction?: (value: unknown) => boolean;
  isExternal?: (value: unknown) => boolean;
  isModuleNamespaceObject?: (value: unknown) => boolean;
  isKeyObject?: (value: unknown) => boolean;
  isCryptoKey?: (value: unknown) => boolean;
  isProxy?: (value: unknown) => boolean;
};

function loadNodeUtilTypes(): NodeUtilTypes | undefined {
  try {
    const proc = (
      globalThis as unknown as {
        process?: { getBuiltinModule?: (id: string) => unknown };
      }
    ).process;
    if (typeof proc?.getBuiltinModule === 'function') {
      const mod = proc.getBuiltinModule('node:util') as
        { types?: NodeUtilTypes } | undefined;
      if (mod?.types && typeof mod.types === 'object') {
        return mod.types;
      }
    }
  } catch {
    // non-Node or restricted runtime
  }
  return undefined;
}

const NODE_UTIL_TYPES = loadNodeUtilTypes();
const OBJECT_PROTO = Object.prototype;
const HAS_OWN = OBJECT_PROTO.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_TO_STRING = OBJECT_PROTO.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const REFLECT_APPLY = Reflect.apply;
const SYMBOL_TO_STRING_TAG = Symbol.toStringTag;
const ERROR_CTOR = Error;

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
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const TYPED_ARRAY_TO_STRING_TAG = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  SYMBOL_TO_STRING_TAG
)?.get;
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
const MAP_ITERATOR_NEXT = (() => {
  try {
    return (
      new Map().entries() as unknown as {
        next?: (...args: unknown[]) => unknown;
      }
    ).next;
  } catch {
    return undefined;
  }
})();
const SET_ITERATOR_NEXT = (() => {
  try {
    return (
      new Set().values() as unknown as {
        next?: (...args: unknown[]) => unknown;
      }
    ).next;
  } catch {
    return undefined;
  }
})();
const ARRAY_ITERATOR_NEXT = (() => {
  try {
    return (
      [][Symbol.iterator]() as unknown as {
        next?: (...args: unknown[]) => unknown;
      }
    ).next;
  } catch {
    return undefined;
  }
})();
const STRING_ITERATOR_NEXT = (() => {
  try {
    return (
      ''[Symbol.iterator]() as unknown as {
        next?: (...args: unknown[]) => unknown;
      }
    ).next;
  } catch {
    return undefined;
  }
})();
const REGEXP_STRING_ITERATOR_NEXT = (() => {
  try {
    return (
      ''.matchAll(/a/g) as unknown as {
        next?: (...args: unknown[]) => unknown;
      }
    ).next;
  } catch {
    return undefined;
  }
})();
const GENERATOR_RETURN = (() => {
  try {
    return (
      (function* () {})() as unknown as {
        return?: (...args: unknown[]) => unknown;
      }
    ).return;
  } catch {
    return undefined;
  }
})();
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function getProtoGetter(
  ctorName: string,
  prop: string
): (() => unknown) | undefined {
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return undefined;
    const proto = (ctor as { prototype?: object }).prototype;
    if (!proto) return undefined;
    return OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, prop)?.get;
  } catch {
    return undefined;
  }
}

function getProtoMethod(
  ctorName: string,
  prop: string
): ((...args: unknown[]) => unknown) | undefined {
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return undefined;
    const proto = (ctor as { prototype?: Record<string, unknown> }).prototype;
    const fn = proto?.[prop];
    return typeof fn === 'function'
      ? (fn as (...args: unknown[]) => unknown)
      : undefined;
  } catch {
    return undefined;
  }
}

function getIntlProbe(
  ctorName: string,
  prop: string,
  isGetter = false
): ((...args: unknown[]) => unknown) | undefined {
  try {
    const intlObj = (
      globalThis as unknown as {
        Intl?: Record<string, { prototype?: Record<string, unknown> }>;
      }
    ).Intl;
    const proto = intlObj?.[ctorName]?.prototype;
    if (!proto) return undefined;
    if (isGetter) {
      return OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, prop)?.get;
    }
    const fn = proto[prop];
    return typeof fn === 'function'
      ? (fn as (...args: unknown[]) => unknown)
      : undefined;
  } catch {
    return undefined;
  }
}

function collectHostBrandSymbols(): ReadonlyArray<symbol> {
  const syms = new Set<symbol>();
  const factories: Array<() => unknown> = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : null),
    () => (typeof FormData === 'function' ? new FormData() : null),
    () => (typeof Response === 'function' ? new Response() : null),
    () =>
      typeof Request === 'function' ? new Request('http://localhost') : null,
    () => {
      if (typeof MessageChannel !== 'function') return null;
      const ch = new MessageChannel();
      const port = ch.port1;
      ch.port1.close();
      ch.port2.close();
      return port;
    },
  ];
  for (const make of factories) {
    try {
      const inst = make();
      if (inst && typeof inst === 'object') {
        for (const sym of OBJ_GET_OWN_PROPERTY_SYMBOLS(inst)) {
          syms.add(sym);
        }
      }
    } catch {
      // global unavailable in this runtime
    }
  }
  return [...syms];
}

function collectProtoSymbolGetters(ctorName: string): ReadonlyArray<Function> {
  const getters: Function[] = [];
  try {
    const ctor = (globalThis as unknown as Record<string, unknown>)[ctorName];
    if (typeof ctor !== 'function') return getters;
    const proto = (ctor as { prototype?: object }).prototype;
    if (!proto) return getters;
    for (const sym of OBJ_GET_OWN_PROPERTY_SYMBOLS(proto)) {
      const getter = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, sym)?.get;
      if (typeof getter !== 'function') continue;
      let throwsOnPlain = false;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        throwsOnPlain = true;
      }
      if (throwsOnPlain) getters.push(getter);
    }
  } catch {
    // ignore unavailable constructor
  }
  return getters;
}

const HOST_BRAND_SYMBOLS = collectHostBrandSymbols();

const CORE_SLOT_PROBES: ReadonlyArray<[Function, unknown[]]> = [
  [DATE_GET_TIME, []],
  [MAP_HAS, [undefined]],
  [SET_HAS, [undefined]],
  [WEAK_MAP_HAS, [WEAK_PROBE]],
  [WEAK_SET_HAS, [WEAK_PROBE]],
  [PROMISE_THEN, [NOOP, NOOP]],
  [STRING_VALUE_OF, []],
  [NUMBER_VALUE_OF, []],
  [BOOLEAN_VALUE_OF, []],
  [SYMBOL_VALUE_OF, []],
  ...(BIGINT_VALUE_OF
    ? ([[BIGINT_VALUE_OF, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(REGEXP_SOURCE
    ? ([[REGEXP_SOURCE, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(ARRAY_BUFFER_BYTE_LENGTH
    ? ([[ARRAY_BUFFER_BYTE_LENGTH, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(SHARED_ARRAY_BUFFER_BYTE_LENGTH
    ? ([[SHARED_ARRAY_BUFFER_BYTE_LENGTH, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(DATA_VIEW_BUFFER
    ? ([[DATA_VIEW_BUFFER, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(MAP_ITERATOR_NEXT
    ? ([[MAP_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(SET_ITERATOR_NEXT
    ? ([[SET_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(GENERATOR_RETURN
    ? ([[GENERATOR_RETURN, []]] as Array<[Function, unknown[]]>)
    : []),
];

const EXTRA_HOST_PROBES: ReadonlyArray<[Function, unknown[]]> = [
  ...(WEAK_REF_DEREF
    ? ([[WEAK_REF_DEREF, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(FINALIZATION_REGISTRY_UNREGISTER
    ? ([[FINALIZATION_REGISTRY_UNREGISTER, [WEAK_PROBE]]] as Array<
        [Function, unknown[]]
      >)
    : []),
  ...(ARRAY_ITERATOR_NEXT
    ? ([[ARRAY_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(STRING_ITERATOR_NEXT
    ? ([[STRING_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(REGEXP_STRING_ITERATOR_NEXT
    ? ([[REGEXP_STRING_ITERATOR_NEXT, []]] as Array<[Function, unknown[]]>)
    : []),
  ...([
    [getProtoGetter('DOMException', 'name'), []],
    [getProtoGetter('AbortController', 'signal'), []],
    [getProtoGetter('AbortSignal', 'aborted'), []],
    [getProtoGetter('URL', 'href'), []],
    [getProtoGetter('URLSearchParams', 'size'), []],
    [getProtoMethod('URLSearchParams', 'entries'), []],
    [
      getProtoMethod('EventTarget', 'removeEventListener'),
      ['__knolo_probe__', NOOP],
    ],
    [getProtoGetter('Event', 'type'), []],
    [getProtoMethod('Headers', 'has'), ['x']],
    ...collectProtoSymbolGetters('Headers').map(
      (getter) => [getter, []] as [Function, unknown[]]
    ),
    [getProtoMethod('FormData', 'has'), ['x']],
    [getProtoGetter('Response', 'status'), []],
    [getProtoGetter('Request', 'url'), []],
    [getProtoGetter('Blob', 'size'), []],
    [getProtoGetter('TextEncoder', 'encoding'), []],
    [getProtoGetter('TextDecoder', 'encoding'), []],
    [getProtoGetter('ReadableStream', 'locked'), []],
    [getProtoGetter('WritableStream', 'locked'), []],
    [getProtoGetter('TransformStream', 'readable'), []],
    [getProtoGetter('MessageChannel', 'port1'), []],
    [getIntlProbe('DateTimeFormat', 'resolvedOptions'), []],
    [getIntlProbe('NumberFormat', 'resolvedOptions'), []],
    [getIntlProbe('Collator', 'resolvedOptions'), []],
    [getIntlProbe('PluralRules', 'resolvedOptions'), []],
    [getIntlProbe('RelativeTimeFormat', 'resolvedOptions'), []],
    [getIntlProbe('ListFormat', 'resolvedOptions'), []],
    [getIntlProbe('Segmenter', 'resolvedOptions'), []],
    [getIntlProbe('DisplayNames', 'resolvedOptions'), []],
    [getIntlProbe('Locale', 'baseName', true), []],
  ].filter(([fn]) => typeof fn === 'function') as Array<[Function, unknown[]]>),
];

const SLOT_CLEARED_OBJECTS = new WeakSet<object>();

function hasOwn(record: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, record, [key]);
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function safeIsArrayBufferView(value: unknown): boolean {
  try {
    return ARRAY_BUFFER_IS_VIEW(value);
  } catch {
    return false;
  }
}

function hasNodeUtilBrand(value: object): boolean {
  const types = NODE_UTIL_TYPES;
  if (!types) return false;
  try {
    if (types.isPromise?.(value)) {
      try {
        REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
      } catch {
        // ignore hostile species constructor
      }
      return true;
    }
    if (
      types.isNativeError?.(value) ||
      types.isDate?.(value) ||
      types.isMap?.(value) ||
      types.isSet?.(value) ||
      types.isWeakMap?.(value) ||
      types.isWeakSet?.(value) ||
      types.isRegExp?.(value) ||
      types.isAnyArrayBuffer?.(value) ||
      types.isArrayBufferView?.(value) ||
      types.isBoxedPrimitive?.(value) ||
      types.isArgumentsObject?.(value) ||
      types.isMapIterator?.(value) ||
      types.isSetIterator?.(value) ||
      types.isGeneratorObject?.(value) ||
      types.isAsyncFunction?.(value) ||
      types.isExternal?.(value) ||
      types.isModuleNamespaceObject?.(value)
    ) {
      return true;
    }
    if (OBJ_GET_OWN_PROPERTY_SYMBOLS(value).length > 0) {
      if (types.isKeyObject?.(value) || types.isCryptoKey?.(value)) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

function hasBuiltinBrand(value: object): boolean {
  for (const sym of HOST_BRAND_SYMBOLS) {
    if (hasOwn(value, sym)) return true;
  }
  if (hasNodeUtilBrand(value)) return true;
  const errCtor = ERROR_CTOR as unknown as { stackTraceLimit?: number };
  let savedLimit: number | undefined;
  let canSuppressStack = false;
  try {
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ERROR_CTOR, 'stackTraceLimit');
    if (
      desc &&
      !hasOwn(desc, 'get') &&
      !hasOwn(desc, 'set') &&
      desc.writable === true
    ) {
      savedLimit = errCtor.stackTraceLimit;
      errCtor.stackTraceLimit = 0;
      canSuppressStack = true;
    }
  } catch {
    canSuppressStack = false;
  }
  try {
    if (!NODE_UTIL_TYPES) {
      if (TYPED_ARRAY_TO_STRING_TAG) {
        try {
          if (
            REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined
          ) {
            return true;
          }
        } catch {
          // not a TypedArray
        }
      }
      for (const [fn, args] of CORE_SLOT_PROBES) {
        try {
          REFLECT_APPLY(fn, value, args);
          return true;
        } catch {
          // not this built-in slot
        }
      }
    }
    for (const [fn, args] of EXTRA_HOST_PROBES) {
      try {
        REFLECT_APPLY(fn, value, args);
        return true;
      } catch {
        // not this host built-in slot
      }
    }
    return false;
  } finally {
    if (canSuppressStack) {
      try {
        errCtor.stackTraceLimit = savedLimit;
      } catch {
        // ignore restore errors
      }
    }
  }
}

type PlanSnapshot = {
  coverageMode: Plan['coverageMode'];
  requirements: Record<Frontier, string[]>;
  floors: Record<Frontier, number>;
  profile: Profile;
  cardinalityBound: number;
  maxCoverVisits: number;
};

type AdmissionSnapshot = {
  evidenceId: string;
  frontier: Frontier;
  requirements: string[];
};

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    !OBJECT_IS(value, -0) &&
    NUMBER_IS_SAFE_INTEGER(value) &&
    value >= 0
  );
}

function isIntrinsicMap(value: unknown): value is Map<unknown, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (safeIsArray(value) || safeIsArrayBufferView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== OBJECT_PROTO && proto !== null) return false;
    if (hasOwn(value, SYMBOL_TO_STRING_TAG)) return false;
    if (value instanceof ERROR_CTOR) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (SLOT_CLEARED_OBJECTS.has(value)) return true;
    if (hasBuiltinBrand(value)) return false;
    if (
      NODE_UTIL_TYPES !== undefined &&
      NODE_UTIL_TYPES.isProxy?.(value) === false
    ) {
      SLOT_CLEARED_OBJECTS.add(value);
    }
    return true;
  } catch {
    return false;
  }
}

function readOwnProperty(
  record: Record<string, unknown>,
  key: string,
  label: string
): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
  } catch {
    throw new TypeError(`${label} property "${key}" could not be read.`);
  }
  if (!desc) {
    throw new TypeError(`${label} is missing required own property "${key}".`);
  }
  if (hasOwn(desc, 'get') || hasOwn(desc, 'set')) {
    if (typeof desc.get !== 'function') return undefined;
    try {
      return REFLECT_APPLY(desc.get, record, []);
    } catch {
      throw new TypeError(`${label} property "${key}" could not be read.`);
    }
  }
  return desc.value;
}

function readArrayLength(arr: readonly unknown[], label: string): number {
  let len: unknown;
  try {
    len = arr.length;
  } catch {
    throw new TypeError(`${label} length could not be read.`);
  }
  if (!isNonNegativeSafeInteger(len)) {
    throw new TypeError(`${label} length is invalid.`);
  }
  return len;
}

function assertArrayLengthUnchanged(
  arr: readonly unknown[],
  expected: number,
  label: string
): void {
  let current: unknown;
  try {
    current = arr.length;
  } catch {
    throw new TypeError(`${label} mutated during validation.`);
  }
  if (!OBJECT_IS(current, expected)) {
    throw new TypeError(`${label} mutated during validation.`);
  }
}

function readArrayElement(
  arr: readonly unknown[],
  index: number,
  label: string
): unknown {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(arr, String(index));
  } catch {
    throw new TypeError(`${label} element could not be read.`);
  }
  if (!desc) {
    throw new TypeError(`${label} must not contain sparse holes.`);
  }
  if (hasOwn(desc, 'get') || hasOwn(desc, 'set')) {
    if (typeof desc.get !== 'function') return undefined;
    try {
      return REFLECT_APPLY(desc.get, arr, []);
    } catch {
      throw new TypeError(`${label} element could not be read.`);
    }
  }
  return desc.value;
}

function snapshotStringArray(
  value: unknown,
  label: string,
  rejectDuplicates: boolean
): string[] {
  if (!safeIsArray(value)) {
    throw new TypeError(`${label} must be an array.`);
  }
  const len = readArrayLength(value, label);
  let keyCount: number;
  try {
    keyCount = Object.keys(value).length;
  } catch {
    throw new TypeError(`${label} keys could not be enumerated.`);
  }
  if (keyCount < len) {
    throw new TypeError(`${label} must not contain sparse holes.`);
  }
  if (len > MAX_COVER_ARRAY_LEN) {
    throw new TypeError(`${label} length is invalid.`);
  }
  const out: string[] = [];
  const seen = rejectDuplicates ? new Set<string>() : null;
  for (let i = 0; i < len; i += 1) {
    assertArrayLengthUnchanged(value, len, label);
    const item = readArrayElement(value, i, label);
    assertArrayLengthUnchanged(value, len, label);
    if (typeof item !== 'string') {
      throw new TypeError(`${label} must contain only strings.`);
    }
    if (seen) {
      if (seen.has(item)) {
        throw new TypeError(`${label} must not contain duplicate entries.`);
      }
      seen.add(item);
    }
    out.push(item);
  }
  assertArrayLengthUnchanged(value, len, label);
  return out;
}

function snapshotPlan(
  plan: unknown,
  label: string,
  options: { requireFloors: boolean; requireSearch: boolean }
): PlanSnapshot {
  if (!isPlainObject(plan)) {
    throw new TypeError(`${label} plan must be a plain object.`);
  }
  const coverageMode = readOwnProperty(plan, 'coverageMode', `${label} plan`);
  if (coverageMode !== 'requirements' && coverageMode !== 'nonempty') {
    throw new TypeError(
      `${label} plan coverageMode must be "requirements" or "nonempty".`
    );
  }
  const rawRequirements = readOwnProperty(
    plan,
    'requirements',
    `${label} plan`
  );
  if (!isPlainObject(rawRequirements)) {
    throw new TypeError(`${label} plan requirements must be a plain object.`);
  }
  const requirements = Object.create(null) as Record<Frontier, string[]>;
  for (const frontier of FRONTIERS) {
    const rawList = readOwnProperty(
      rawRequirements,
      frontier,
      `${label} plan requirements`
    );
    requirements[frontier] = snapshotStringArray(
      rawList,
      `${label} plan requirements.${frontier}`,
      true
    );
  }

  const floors = Object.create(null) as Record<Frontier, number>;
  if (options.requireFloors) {
    const rawFloors = readOwnProperty(plan, 'floors', `${label} plan`);
    if (!isPlainObject(rawFloors)) {
      throw new TypeError(`${label} plan floors must be a plain object.`);
    }
    for (const frontier of FRONTIERS) {
      const rawFloor = readOwnProperty(
        rawFloors,
        frontier,
        `${label} plan floors`
      );
      if (typeof rawFloor !== 'string') {
        throw new TypeError(
          `${label} plan floors.${frontier} must be a string.`
        );
      }
      const parsed = floorMicros(rawFloor);
      if (parsed === null) {
        throw new TypeError(
          `${label} plan floors.${frontier} is not a valid floor.`
        );
      }
      floors[frontier] = parsed;
    }
  } else {
    for (const frontier of FRONTIERS) floors[frontier] = 0;
  }

  let profile: Profile = 'minimum-cover';
  let cardinalityBound = 0;
  let maxCoverVisits = 0;
  if (options.requireSearch) {
    const rawProfile = readOwnProperty(plan, 'profile', `${label} plan`);
    if (typeof rawProfile !== 'string' || !PROFILE_SET.has(rawProfile)) {
      throw new TypeError(`${label} plan profile is not recognized.`);
    }
    profile = rawProfile as Profile;

    const rawCardinality = readOwnProperty(
      plan,
      'cardinalityBound',
      `${label} plan`
    );
    if (!isNonNegativeSafeInteger(rawCardinality)) {
      throw new TypeError(
        `${label} plan cardinalityBound must be a non-negative safe integer.`
      );
    }
    cardinalityBound = rawCardinality;

    const rawBounds = readOwnProperty(plan, 'bounds', `${label} plan`);
    if (!isPlainObject(rawBounds)) {
      throw new TypeError(`${label} plan bounds must be a plain object.`);
    }
    const rawLimit = readOwnProperty(
      rawBounds,
      'maxCoverVisits',
      `${label} plan bounds`
    );
    if (!isNonNegativeSafeInteger(rawLimit)) {
      throw new TypeError(
        `${label} plan bounds.maxCoverVisits must be a non-negative safe integer.`
      );
    }
    maxCoverVisits = rawLimit;
  }

  return {
    coverageMode,
    requirements,
    floors,
    profile,
    cardinalityBound,
    maxCoverVisits,
  };
}

function snapshotAdmissions(
  admissions: unknown,
  label: string
): AdmissionSnapshot[] {
  const admLabel = `${label} admissions`;
  if (!safeIsArray(admissions)) {
    throw new TypeError(`${admLabel} must be an array.`);
  }
  const len = readArrayLength(admissions, admLabel);
  let keyCount: number;
  try {
    keyCount = Object.keys(admissions).length;
  } catch {
    throw new TypeError(`${admLabel} keys could not be enumerated.`);
  }
  if (keyCount < len) {
    throw new TypeError(`${admLabel} must not contain sparse holes.`);
  }
  if (len > MAX_COVER_ARRAY_LEN) {
    throw new TypeError(`${admLabel} length is invalid.`);
  }
  const out: AdmissionSnapshot[] = [];
  for (let i = 0; i < len; i += 1) {
    assertArrayLengthUnchanged(admissions, len, admLabel);
    const item = readArrayElement(admissions, i, admLabel);
    assertArrayLengthUnchanged(admissions, len, admLabel);
    if (!isPlainObject(item)) {
      throw new TypeError(`${admLabel}[${i}] must be a plain object.`);
    }
    const applicable = readOwnProperty(item, 'applicable', `${admLabel}[${i}]`);
    if (typeof applicable !== 'boolean') {
      throw new TypeError(`${admLabel}[${i}].applicable must be a boolean.`);
    }
    if (!applicable) continue;
    const evidenceId = readOwnProperty(item, 'evidenceId', `${admLabel}[${i}]`);
    if (typeof evidenceId !== 'string') {
      throw new TypeError(`${admLabel}[${i}].evidenceId must be a string.`);
    }
    const frontier = readOwnProperty(item, 'frontier', `${admLabel}[${i}]`);
    if (typeof frontier !== 'string' || !FRONTIER_SET.has(frontier)) {
      throw new TypeError(
        `${admLabel}[${i}].frontier is not a valid frontier.`
      );
    }
    const rawReqs = readOwnProperty(item, 'requirements', `${admLabel}[${i}]`);
    const requirements = snapshotStringArray(
      rawReqs,
      `${admLabel}[${i}].requirements`,
      false
    );
    out.push({ evidenceId, frontier: frontier as Frontier, requirements });
  }
  assertArrayLengthUnchanged(admissions, len, admLabel);
  return out;
}

export type CoverOutcome = {
  status: Status;
  evidenceIds: string[];
  choices: EvidenceChoice[];
  decision: Decision;
};

type Candidate = {
  id: string;
  mask: string;
  requirements: Map<Frontier, Set<string>>;
  nonempty: Set<Frontier>;
  tokens: string[];
  bits: Record<Frontier, bigint>;
};

export function floorMicros(floor: string): number | null {
  if (typeof floor !== 'string') return null;
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(floor);
  if (!match) return null;
  const wholeDigits = match[1].replace(/^0+(?=\d)/, '');
  if (wholeDigits.length > 10) return null;
  const frac = (match[2] ?? '').padEnd(6, '0');
  const scaledBig = BigInt(wholeDigits) * 1_000_000n + BigInt(frac);
  if (scaledBig > MAX_SAFE_BIGINT) return null;
  const scaled = Number(scaledBig);
  if (!NUMBER_IS_SAFE_INTEGER(scaled) || OBJECT_IS(scaled, -0) || scaled < 0) {
    return null;
  }
  return scaled;
}

function passes(covered: number, required: number, micros: number): boolean {
  if (required === 0) return true;
  return BigInt(covered) * 1_000_000n >= BigInt(micros) * BigInt(required);
}

export function asciiTokens(text: string): string[] {
  if (typeof text !== 'string') {
    throw new TypeError('KAR asciiTokens text must be a string.');
  }
  const folded = text.replace(/[A-Z]/g, (char) =>
    String.fromCharCode(char.charCodeAt(0) + 32)
  );
  return folded.split(/[^0-9a-z]+/).filter((token) => token.length > 0);
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x === 0n ? 1n : x;
}

type Rat = { n: bigint; d: bigint };

function reduce(n: bigint, d: bigint): Rat {
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}

function jaccard(a: readonly string[], b: readonly string[]): Rat {
  const left = new Set(a);
  const right = new Set(b);
  if (left.size === 0 && right.size === 0) return { n: 1n, d: 1n };
  let inter = 0;
  for (const token of left) if (right.has(token)) inter += 1;
  const union = left.size + right.size - inter;
  if (union === 0) return { n: 0n, d: 1n };
  return { n: BigInt(inter), d: BigInt(union) };
}

function redundancy(items: readonly Candidate[]): Rat {
  if (items.length < 2) return { n: 0n, d: 1n };
  let sumN = 0n;
  let sumD = 1n;
  let pairs = 0;
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const part = jaccard(items[i].tokens, items[j].tokens);
      sumN = sumN * part.d + part.n * sumD;
      sumD *= part.d;
      const g = gcd(sumN, sumD);
      sumN /= g;
      sumD /= g;
      pairs += 1;
    }
  }
  return reduce(sumN, BigInt(pairs) * sumD);
}

function compareRat(a: Rat, b: Rat): number {
  const left = a.n * b.d;
  const right = b.n * a.d;
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function toRational(value: Rat): Rational {
  if (
    value.n < -MAX_SAFE_BIGINT ||
    value.n > MAX_SAFE_BIGINT ||
    value.d <= 0n ||
    value.d > MAX_SAFE_BIGINT
  ) {
    throw new RangeError('KAR redundancy rational exceeds safe integer range.');
  }
  return { numerator: Number(value.n), denominator: Number(value.d) };
}

function popcount(value: bigint): number {
  let count = 0;
  let rest = value;
  while (rest > 0n) {
    rest &= rest - 1n;
    count += 1;
  }
  return count;
}

function emptyBits(): Record<Frontier, bigint> {
  return { F_S: 0n, F_O: 0n, F_Q: 0n, F_T: 0n, F_A: 0n };
}

function requirementBits(
  plan: PlanSnapshot,
  requirements: Map<Frontier, Set<string>>
): Record<Frontier, bigint> {
  const bits = emptyBits();
  if (plan.coverageMode !== 'requirements') return bits;
  for (const frontier of FRONTIERS) {
    const have = requirements.get(frontier);
    if (!have) continue;
    const list = plan.requirements[frontier];
    let mask = 0n;
    for (let index = 0; index < list.length; index += 1) {
      if (have.has(list[index])) mask |= 1n << BigInt(index);
    }
    bits[frontier] = mask;
  }
  return bits;
}

function coverageOf(
  plan: PlanSnapshot,
  chosen: readonly Candidate[],
  micros: Record<Frontier, number>
): {
  pairs: Record<Frontier, CoveragePair>;
  ok: boolean;
  counts: Record<Frontier, number>;
} {
  const pairs = {} as Record<Frontier, CoveragePair>;
  const counts = {} as Record<Frontier, number>;
  let ok = true;
  for (const frontier of FRONTIERS) {
    const requiredList = plan.requirements[frontier];
    let covered = 0;
    let required = 0;
    if (plan.coverageMode === 'requirements') {
      required = requiredList.length;
      if (required > 0) {
        let mask = 0n;
        for (const candidate of chosen) mask |= candidate.bits[frontier];
        covered = popcount(mask);
      }
    } else {
      required = 1;
      covered = chosen.some((candidate) => candidate.nonempty.has(frontier))
        ? 1
        : 0;
    }
    pairs[frontier] = { covered, required };
    counts[frontier] = covered;
    if (!passes(covered, required, micros[frontier])) ok = false;
  }
  return { pairs, ok, counts };
}

function maskKey(
  bits: Record<Frontier, bigint>,
  nonempty: Set<Frontier>,
  plan: PlanSnapshot
): string {
  if (plan.coverageMode === 'nonempty') return [...nonempty].sort().join(',');
  const parts: string[] = [];
  for (const frontier of FRONTIERS) {
    if (bits[frontier] !== 0n)
      parts.push(`${frontier}:${bits[frontier].toString(16)}`);
  }
  return parts.join(';');
}

function buildCandidates(
  plan: PlanSnapshot,
  admissions: readonly AdmissionSnapshot[],
  texts: ReadonlyMap<string, string>,
  label: string,
  needTokens: boolean
): Candidate[] {
  if (!isIntrinsicMap(texts)) {
    throw new TypeError(`${label} texts must be a Map.`);
  }
  const grouped = new Map<string, Candidate>();
  for (const admission of admissions) {
    let candidate = grouped.get(admission.evidenceId);
    if (!candidate) {
      const rawText = REFLECT_APPLY(MAP_GET, texts, [admission.evidenceId]);
      if (rawText !== undefined && typeof rawText !== 'string') {
        throw new TypeError(`${label} texts map values must be strings.`);
      }
      candidate = {
        id: admission.evidenceId,
        mask: '',
        requirements: new Map(),
        nonempty: new Set(),
        tokens: needTokens ? asciiTokens(rawText ?? '') : [],
        bits: emptyBits(),
      };
      grouped.set(admission.evidenceId, candidate);
    }
    candidate.nonempty.add(admission.frontier);
    const bucket =
      candidate.requirements.get(admission.frontier) ?? new Set<string>();
    for (const requirement of admission.requirements) bucket.add(requirement);
    candidate.requirements.set(admission.frontier, bucket);
  }
  const candidates: Candidate[] = [];
  for (const candidate of grouped.values()) {
    candidate.bits = requirementBits(plan, candidate.requirements);
    candidate.mask = maskKey(candidate.bits, candidate.nonempty, plan);
    if (
      plan.coverageMode === 'nonempty'
        ? candidate.nonempty.size > 0
        : candidate.mask.length > 0
    ) {
      candidates.push(candidate);
    }
  }
  candidates.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return candidates;
}

function* combinations(
  items: readonly Candidate[],
  size: number
): Generator<Candidate[]> {
  const n = items.length;
  if (size === 0) {
    yield [];
    return;
  }
  if (size > n) return;
  const index = Array.from({ length: size }, (_, i) => i);
  while (true) {
    yield index.map((offset) => items[offset]);
    let cursor = size - 1;
    while (cursor >= 0 && index[cursor] === n - size + cursor) cursor -= 1;
    if (cursor < 0) return;
    index[cursor] += 1;
    for (let next = cursor + 1; next < size; next += 1)
      index[next] = index[next - 1] + 1;
  }
}

function compareIdTuples(
  left: readonly string[],
  right: readonly string[]
): number {
  const minLen = Math.min(left.length, right.length);
  for (let i = 0; i < minLen; i += 1) {
    if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
  }
  return left.length - right.length;
}

function betterExp1(
  left: { counts: Record<Frontier, number>; ids: string[] },
  right: { counts: Record<Frontier, number>; ids: string[] }
): boolean {
  for (const frontier of ['F_O', 'F_S', 'F_Q', 'F_T', 'F_A'] as const) {
    if (left.counts[frontier] !== right.counts[frontier])
      return left.counts[frontier] > right.counts[frontier];
  }
  if (left.ids.length !== right.ids.length)
    return left.ids.length < right.ids.length;
  return compareIdTuples(left.ids, right.ids) < 0;
}

function minimumCoverPool(
  plan: PlanSnapshot,
  base: readonly Candidate[]
): Candidate[] {
  if (plan.profile !== 'minimum-cover') return [...base];
  const best = new Map<string, Candidate>();
  for (const candidate of base) {
    const current = best.get(candidate.mask);
    if (!current || candidate.id < current.id)
      best.set(candidate.mask, candidate);
  }
  return [...best.values()].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  );
}

export type CoverShape = {
  candidates: number;
  distinctRequirementMasks: number;
  searchPool: number;
  cardinalityBound: number;
  maxCoverVisits: number;
};

/** Advisory pool shape. Does not search and does not select evidence. */
export function inspectCoverShape(
  plan: Plan,
  admissions: readonly Admission[],
  texts: ReadonlyMap<string, string>
): CoverShape {
  const planSnapshot = snapshotPlan(plan, 'KAR inspectCoverShape', {
    requireFloors: false,
    requireSearch: true,
  });
  const admissionSnapshot = snapshotAdmissions(
    admissions,
    'KAR inspectCoverShape'
  );
  const base = buildCandidates(
    planSnapshot,
    admissionSnapshot,
    texts,
    'KAR inspectCoverShape',
    false
  );
  const masks = new Set(base.map((candidate) => candidate.mask));
  const pool = minimumCoverPool(planSnapshot, base);
  return {
    candidates: base.length,
    distinctRequirementMasks: masks.size,
    searchPool: pool.length,
    cardinalityBound: planSnapshot.cardinalityBound,
    maxCoverVisits: planSnapshot.maxCoverVisits,
  };
}

export function selectCover(
  plan: Plan,
  admissions: readonly Admission[],
  texts: ReadonlyMap<string, string>
): CoverOutcome {
  const planSnapshot = snapshotPlan(plan, 'KAR selectCover', {
    requireFloors: true,
    requireSearch: true,
  });
  const admissionSnapshot = snapshotAdmissions(admissions, 'KAR selectCover');
  const micros = planSnapshot.floors;
  const base = buildCandidates(
    planSnapshot,
    admissionSnapshot,
    texts,
    'KAR selectCover',
    planSnapshot.profile === 'minimum-cover-redundancy-v1'
  );
  const pool = minimumCoverPool(planSnapshot, base);

  const limit = planSnapshot.maxCoverVisits;
  let visits = 0;
  const exceed = (): CoverOutcome =>
    finish(
      planSnapshot,
      'SEARCH_BOUND_EXCEEDED',
      [],
      zeroPairs(planSnapshot),
      micros
    );

  if (planSnapshot.profile === 'minimum-cover') {
    const maxSize = Math.min(planSnapshot.cardinalityBound, pool.length);
    for (let size = 0; size <= maxSize; size += 1) {
      for (const combo of combinations(pool, size)) {
        visits += 1;
        if (visits > limit) return exceed();
        const scored = coverageOf(planSnapshot, combo, micros);
        if (scored.ok)
          return finish(planSnapshot, 'SATISFIED', combo, scored.pairs, micros);
      }
    }
    return finish(
      planSnapshot,
      'UNSATISFIED_EVIDENCE_REQUIREMENTS',
      [],
      zeroPairs(planSnapshot),
      micros
    );
  }

  let best: {
    combo: Candidate[];
    pairs: Record<Frontier, CoveragePair>;
    counts: Record<Frontier, number>;
  } | null = null;
  const maxSize = Math.min(planSnapshot.cardinalityBound, pool.length);
  for (let size = 0; size <= maxSize; size += 1) {
    const feasibleAtSize: {
      combo: Candidate[];
      pairs: Record<Frontier, CoveragePair>;
      counts: Record<Frontier, number>;
    }[] = [];
    for (const combo of combinations(pool, size)) {
      visits += 1;
      if (visits > limit) return exceed();
      const scored = coverageOf(planSnapshot, combo, micros);
      if (scored.ok)
        feasibleAtSize.push({
          combo,
          pairs: scored.pairs,
          counts: scored.counts,
        });
    }
    if (
      planSnapshot.profile === 'minimum-cover-redundancy-v1' &&
      feasibleAtSize.length > 0
    ) {
      const scoredFeasible = feasibleAtSize.map((entry) => ({
        entry,
        red: redundancy(entry.combo),
        ids: entry.combo.map((item) => item.id),
      }));
      scoredFeasible.sort((left, right) => {
        const redundancyOrder = compareRat(left.red, right.red);
        if (redundancyOrder !== 0) return redundancyOrder;
        return compareIdTuples(left.ids, right.ids);
      });
      const winner = scoredFeasible[0];
      return finish(
        planSnapshot,
        'SATISFIED',
        winner.entry.combo,
        winner.entry.pairs,
        micros,
        winner.red
      );
    }
    if (planSnapshot.profile === 'exp1-lexicographic') {
      for (const item of feasibleAtSize) {
        const ids = item.combo.map((candidate) => candidate.id);
        if (
          !best ||
          betterExp1(
            { counts: item.counts, ids },
            {
              counts: best.counts,
              ids: best.combo.map((candidate) => candidate.id),
            }
          )
        ) {
          best = item;
        }
      }
    }
  }
  if (best)
    return finish(planSnapshot, 'SATISFIED', best.combo, best.pairs, micros);
  return finish(
    planSnapshot,
    'UNSATISFIED_EVIDENCE_REQUIREMENTS',
    [],
    zeroPairs(planSnapshot),
    micros
  );
}

function zeroPairs(plan: PlanSnapshot): Record<Frontier, CoveragePair> {
  const pairs = {} as Record<Frontier, CoveragePair>;
  for (const frontier of FRONTIERS) {
    pairs[frontier] = {
      covered: 0,
      required:
        plan.coverageMode === 'requirements'
          ? plan.requirements[frontier].length
          : 1,
    };
  }
  return pairs;
}

function finish(
  plan: PlanSnapshot,
  status: Status,
  combo: readonly Candidate[],
  pairs: Record<Frontier, CoveragePair>,
  micros: Record<Frontier, number>,
  redundant?: Rat
): CoverOutcome {
  const evidenceIds = combo.map((candidate) => candidate.id).sort();
  const choices: EvidenceChoice[] = evidenceIds.map((evidenceId) => {
    const candidate = combo.find((item) => item.id === evidenceId)!;
    return { evidenceId, frontiers: [...candidate.nonempty].sort() };
  });
  const scored =
    status === 'SATISFIED' ? { pairs } : { pairs: zeroPairs(plan) };
  const recorded =
    status === 'SATISFIED'
      ? coverageOf(plan, combo, micros).pairs
      : scored.pairs;
  const decision: Decision = {
    status,
    profile: plan.profile,
    cardinality: status === 'SATISFIED' ? evidenceIds.length : 0,
    coverage: recorded,
  };
  if (
    redundant &&
    plan.profile === 'minimum-cover-redundancy-v1' &&
    status === 'SATISFIED'
  ) {
    decision.redundancy = toRational(redundant);
  }
  return { status, evidenceIds, choices, decision };
}

export function evidenceSetRoot(choices: readonly EvidenceChoice[]): string {
  return digest(choices);
}

export function decisionRoot(decision: Decision): string {
  return digest(decision);
}

/** Coverage of one evidence set. Used by the explainer. Does not search. */
export function coversPlan(
  plan: Plan,
  admissions: readonly Admission[],
  texts: ReadonlyMap<string, string>,
  evidenceIds: readonly string[]
): boolean {
  const idSet = new Set(
    snapshotStringArray(evidenceIds, 'KAR coversPlan evidenceIds', false)
  );
  const planSnapshot = snapshotPlan(plan, 'KAR coversPlan', {
    requireFloors: true,
    requireSearch: false,
  });
  const admissionSnapshot = snapshotAdmissions(admissions, 'KAR coversPlan');
  const base = buildCandidates(
    planSnapshot,
    admissionSnapshot,
    texts,
    'KAR coversPlan',
    false
  );
  const chosen = base.filter((candidate) => idSet.has(candidate.id));
  return coverageOf(planSnapshot, chosen, planSnapshot.floors).ok;
}
