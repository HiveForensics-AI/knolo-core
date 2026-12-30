import { floorMicros } from './cover.js';
import { isFrontier } from './graph.js';
import {
  FRONTIERS,
  PROFILES,
  type Bounds,
  type Frontier,
  type Plan,
  type WitnessRecord,
} from './types.js';

const MAX_PLAN_COLLECTION_LENGTH = 100_000;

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

function onlyKeys(
  value: Record<string, unknown>,
  allowed: readonly string[]
): boolean {
  try {
    return Object.keys(value).every((key) => allowed.includes(key));
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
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

function readOwnField(
  record: object,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
    if (!desc) return { ok: true, present: false, value: undefined };
    if (hasOwn(desc, 'get') || hasOwn(desc, 'set')) {
      if (typeof desc.get !== 'function') {
        return { ok: true, present: true, value: undefined };
      }
      return {
        ok: true,
        present: true,
        value: REFLECT_APPLY(desc.get, record, []),
      };
    }
    return { ok: true, present: true, value: desc.value };
  } catch {
    return { ok: false };
  }
}

function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  // Date.UTC maps years 0-99 to 1900-1999, so set the year explicitly.
  const parsed = new Date(0);
  parsed.setUTCFullYear(year, month - 1, day);
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function integer(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    !Object.is(value, -0) &&
    Number.isInteger(value) &&
    Number.isSafeInteger(value)
  );
}

function snapshotDenseArray(value: unknown): unknown[] | null {
  if (!safeIsArray(value)) return null;
  let len: unknown;
  try {
    len = value.length;
  } catch {
    return null;
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0) ||
    len > MAX_PLAN_COLLECTION_LENGTH
  ) {
    return null;
  }
  let keyCount: number;
  try {
    keyCount = Object.keys(value).length;
  } catch {
    return null;
  }
  if (keyCount < len) return null;
  const out: unknown[] = [];
  for (let i = 0; i < len; i += 1) {
    let beforeLen: unknown;
    try {
      beforeLen = value.length;
    } catch {
      return null;
    }
    if (!Object.is(beforeLen, len)) return null;
    const elem = readOwnField(value, String(i));
    if (!elem.ok || !elem.present) return null;
    let afterLen: unknown;
    try {
      afterLen = value.length;
    } catch {
      return null;
    }
    if (!Object.is(afterLen, len)) return null;
    out.push(elem.value);
  }
  let endLen: unknown;
  try {
    endLen = value.length;
  } catch {
    return null;
  }
  if (!Object.is(endLen, len)) return null;
  return out;
}

function stringList(value: unknown): string[] | null {
  const rawItems = snapshotDenseArray(value);
  if (!rawItems) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const item = rawItems[i];
    if (typeof item !== 'string' || item.length === 0 || seen.has(item)) {
      return null;
    }
    seen.add(item);
    out.push(item);
  }
  return out;
}

export function validatePlan(input: unknown): Plan | null {
  if (!isRecord(input)) return null;
  if (
    !onlyKeys(input, [
      'version',
      'anchor',
      'frontierMap',
      'depth',
      'cardinalityBound',
      'coverageMode',
      'requirements',
      'floors',
      'profile',
      'asOf',
      'minAuthority',
      'bounds',
      'lexical',
    ])
  ) {
    return null;
  }
  const versionField = readOwnField(input, 'version');
  if (!versionField.ok || versionField.value !== 1) return null;
  const depthField = readOwnField(input, 'depth');
  if (!depthField.ok || !integer(depthField.value) || depthField.value < 0) {
    return null;
  }
  const depth = depthField.value;
  const cardinalityField = readOwnField(input, 'cardinalityBound');
  if (
    !cardinalityField.ok ||
    !integer(cardinalityField.value) ||
    cardinalityField.value < 0
  ) {
    return null;
  }
  const cardinalityBound = cardinalityField.value;
  const coverageModeField = readOwnField(input, 'coverageMode');
  if (
    !coverageModeField.ok ||
    (coverageModeField.value !== 'requirements' &&
      coverageModeField.value !== 'nonempty')
  ) {
    return null;
  }
  const coverageMode = coverageModeField.value;
  const profileField = readOwnField(input, 'profile');
  if (
    !profileField.ok ||
    typeof profileField.value !== 'string' ||
    !(PROFILES as readonly string[]).includes(profileField.value)
  ) {
    return null;
  }
  const profile = profileField.value;
  const asOfField = readOwnField(input, 'asOf');
  if (
    !asOfField.ok ||
    typeof asOfField.value !== 'string' ||
    !isValidCalendarDate(asOfField.value)
  ) {
    return null;
  }
  const asOf = asOfField.value;
  const minAuthorityField = readOwnField(input, 'minAuthority');
  if (
    !minAuthorityField.ok ||
    (minAuthorityField.value !== null && !integer(minAuthorityField.value))
  ) {
    return null;
  }
  const minAuthority = minAuthorityField.value;
  const anchorField = readOwnField(input, 'anchor');
  const frontierMapField = readOwnField(input, 'frontierMap');
  const requirementsField = readOwnField(input, 'requirements');
  const floorsField = readOwnField(input, 'floors');
  const boundsField = readOwnField(input, 'bounds');
  const lexicalField = readOwnField(input, 'lexical');
  if (
    !anchorField.ok ||
    !frontierMapField.ok ||
    !requirementsField.ok ||
    !floorsField.ok ||
    !boundsField.ok ||
    !lexicalField.ok
  ) {
    return null;
  }
  const anchor = validateAnchor(anchorField.value);
  const frontierMap = validateFrontierMap(frontierMapField.value);
  const requirements = validateFrontierRecord(
    requirementsField.value,
    stringList
  );
  const floors = validateFloors(floorsField.value);
  const bounds = validateBounds(boundsField.value);
  const lexical = validateLexical(lexicalField.value);
  if (
    !anchor ||
    !frontierMap ||
    !requirements ||
    !floors ||
    !bounds ||
    lexical === undefined
  ) {
    return null;
  }
  for (const frontier of FRONTIERS) {
    if (requirements[frontier].length > bounds.maxRequirementsPerFrontier) {
      return null;
    }
  }
  return {
    version: 1,
    anchor,
    frontierMap,
    depth,
    cardinalityBound,
    coverageMode,
    requirements,
    floors,
    profile: profile as Plan['profile'],
    asOf,
    minAuthority: minAuthority as number | null,
    bounds,
    lexical,
  };
}

function validateAnchor(input: unknown): Plan['anchor'] | null {
  if (!isRecord(input)) return null;
  const modeField = readOwnField(input, 'mode');
  if (!modeField.ok) return null;
  const mode = modeField.value;
  if (mode === 'recompute') {
    if (!onlyKeys(input, ['mode', 'procedure'])) return null;
    const procedureField = readOwnField(input, 'procedure');
    if (!procedureField.ok || procedureField.value !== 'member-id-v1') {
      return null;
    }
    return { mode: 'recompute', procedure: 'member-id-v1' };
  }
  if (mode === 'supplied') {
    if (!onlyKeys(input, ['mode', 'witness'])) return null;
    const rawWitnessField = readOwnField(input, 'witness');
    if (!rawWitnessField.ok) return null;
    const rawWitness = snapshotDenseArray(rawWitnessField.value);
    if (!rawWitness) return null;
    const witness: WitnessRecord[] = [];
    for (let i = 0; i < rawWitness.length; i += 1) {
      const item = rawWitness[i];
      if (!isRecord(item) || !onlyKeys(item, ['nodeId', 'queryTerm'])) {
        return null;
      }
      const nodeIdField = readOwnField(item, 'nodeId');
      if (
        !nodeIdField.ok ||
        typeof nodeIdField.value !== 'string' ||
        nodeIdField.value.length === 0
      ) {
        return null;
      }
      const record: WitnessRecord = { nodeId: nodeIdField.value };
      const queryTermField = readOwnField(item, 'queryTerm');
      if (!queryTermField.ok) return null;
      if (queryTermField.value !== undefined) {
        if (typeof queryTermField.value !== 'string') return null;
        record.queryTerm = queryTermField.value;
      }
      witness.push(record);
    }
    return { mode: 'supplied', witness };
  }
  return null;
}

function validateFrontierMap(input: unknown): Record<string, Frontier> | null {
  if (!isRecord(input)) return null;
  let keys: string[];
  try {
    keys = Object.keys(input);
  } catch {
    return null;
  }
  if (keys.length > MAX_PLAN_COLLECTION_LENGTH) return null;
  const map = Object.create(null) as Record<string, Frontier>;
  for (let i = 0; i < keys.length; i += 1) {
    const symbol = keys[i];
    if (symbol.length === 0) return null;
    const labelField = readOwnField(input, symbol);
    if (
      !labelField.ok ||
      !labelField.present ||
      !isFrontier(labelField.value)
    ) {
      return null;
    }
    Object.defineProperty(map, symbol, {
      value: labelField.value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return map;
}

function validateFrontierRecord<T>(
  input: unknown,
  parse: (value: unknown) => T | null
): Record<Frontier, T> | null {
  if (!isRecord(input) || !onlyKeys(input, FRONTIERS)) return null;
  const out = {} as Record<Frontier, T>;
  for (const frontier of FRONTIERS) {
    const field = readOwnField(input, frontier);
    if (!field.ok || !field.present) return null;
    const parsed = parse(field.value);
    if (parsed === null) return null;
    out[frontier] = parsed;
  }
  return out;
}

function validateFloors(input: unknown): Record<Frontier, string> | null {
  return validateFrontierRecord(input, (value) => {
    if (typeof value !== 'string') return null;
    const parsed = floorMicros(value);
    if (
      parsed === null ||
      !Number.isSafeInteger(parsed) ||
      Object.is(parsed, -0) ||
      parsed < 0
    ) {
      return null;
    }
    return value;
  });
}

function validateBounds(input: unknown): Bounds | null {
  if (!isRecord(input)) return null;
  const names = [
    'maxAnchorNodes',
    'maxClosureNodes',
    'maxClosureEdges',
    'maxFrontierEvidence',
    'maxRequirementsPerFrontier',
    'maxEvidenceBindings',
    'maxCoverVisits',
  ] as const;
  if (!onlyKeys(input, names)) return null;
  const bounds = {} as Bounds;
  for (const name of names) {
    const field = readOwnField(input, name);
    if (!field.ok || !integer(field.value) || field.value < 0) return null;
    bounds[name] = field.value;
  }
  return bounds;
}

function validateLexical(input: unknown): Plan['lexical'] | null | undefined {
  if (input === null) return null;
  if (!isRecord(input) || !onlyKeys(input, ['frontier', 'evidenceIds'])) {
    return undefined;
  }
  const frontierField = readOwnField(input, 'frontier');
  const rawIdsField = readOwnField(input, 'evidenceIds');
  if (
    !frontierField.ok ||
    !rawIdsField.ok ||
    !isFrontier(frontierField.value)
  ) {
    return undefined;
  }
  const rawIds = snapshotDenseArray(rawIdsField.value);
  if (!rawIds) return undefined;
  const evidenceIds: string[] = [];
  for (let i = 0; i < rawIds.length; i += 1) {
    const id = rawIds[i];
    if (typeof id !== 'string' || id.length === 0) return undefined;
    evidenceIds.push(id);
  }
  return { frontier: frontierField.value, evidenceIds };
}
