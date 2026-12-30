export const KNOWLEDGE_CATEGORIES = Object.freeze([
  'coding',
  'math',
  'science',
  'news',
  'business',
  'security',
  'writing',
  'general',
]);

const MAX_CATEGORY_INPUT_LENGTH = 1024;

const REFLECT_APPLY = Reflect.apply;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const NOOP = () => {};
const WEAK_PROBE = {};

const NODE_UTIL_TYPES = (() => {
  try {
    const proc = globalThis.process;
    if (typeof proc?.getBuiltinModule === 'function') {
      return proc.getBuiltinModule('node:util')?.types;
    }
  } catch {
    /* non-Node runtime */
  }
  return undefined;
})();

const TYPED_ARRAY_PROTO = OBJ_GET_PROTO(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLength =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const dataViewByteLengthGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const mapSizeGetter = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const setSizeGetter = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const dateValueOf = Date.prototype.valueOf;
const regExpSourceGetter = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const promiseThen = Promise.prototype.then;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;
const bigIntValueOf =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const weakRefDeref =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const finalizationUnregister =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const urlspToString =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.toString
    : undefined;
const eventTargetRemoveListener =
  typeof EventTarget === 'function'
    ? EventTarget.prototype.removeEventListener
    : undefined;
const INSTANCE_BRAND_SYMBOLS = (() => {
  const syms = new Set();
  const factories = [
    () => (typeof EventTarget === 'function' ? new EventTarget() : undefined),
    () => (typeof Headers === 'function' ? new Headers() : undefined),
    () => (typeof FormData === 'function' ? new FormData() : undefined),
    () => (typeof Response === 'function' ? new Response() : undefined),
    () =>
      typeof Request === 'function'
        ? new Request('https://example.invalid')
        : undefined,
  ];
  for (const make of factories) {
    try {
      const inst = make();
      if (inst && typeof inst === 'object') {
        for (const sym of Object.getOwnPropertySymbols(inst)) {
          syms.add(sym);
        }
      }
    } catch {
      /* ctor unavailable in this runtime */
    }
  }
  return [...syms];
})();
const arrayIterNext = OBJ_GET_PROTO([][Symbol.iterator]()).next;
const stringIterNext = OBJ_GET_PROTO(''[Symbol.iterator]()).next;
const regexpStrIterNext = OBJ_GET_PROTO(''.matchAll(/a/g)).next;
const mapIterNext = OBJ_GET_PROTO(new Map()[Symbol.iterator]()).next;
const setIterNext = OBJ_GET_PROTO(new Set()[Symbol.iterator]()).next;
const genReturn = OBJ_GET_PROTO((function* () {})()).return;

function protoGetter(ctorName, prop) {
  const ctor = globalThis[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = ctor.prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

function protoMethod(ctorName, method) {
  const ctor = globalThis[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = ctor.prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  const fn = proto[method];
  return typeof fn === 'function' ? fn : undefined;
}

function protoSymbolGetters(ctorName) {
  const ctor = globalThis[ctorName];
  if (typeof ctor !== 'function') return [];
  const proto = ctor.prototype;
  if (!proto || typeof proto !== 'object') return [];
  const out = [];
  for (const sym of Object.getOwnPropertySymbols(proto)) {
    const getter = Object.getOwnPropertyDescriptor(proto, sym)?.get;
    if (typeof getter === 'function') {
      out.push([getter, []]);
    }
  }
  return out;
}

function intlMethod(ctorName, method) {
  if (typeof Intl !== 'object' || Intl === null) return undefined;
  const ctor = Intl[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = ctor.prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  const fn = proto[method];
  return typeof fn === 'function' ? fn : undefined;
}

function intlGetter(ctorName, prop) {
  if (typeof Intl !== 'object' || Intl === null) return undefined;
  const ctor = Intl[ctorName];
  if (typeof ctor !== 'function') return undefined;
  const proto = ctor.prototype;
  if (!proto || typeof proto !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(proto, prop)?.get;
}

const FALLBACK_BRAND_PROBES = [
  [dateValueOf, []],
  [regExpSourceGetter, []],
  [mapSizeGetter, []],
  [setSizeGetter, []],
  [arrayBufferByteLengthGetter, []],
  [sharedArrayBufferByteLength, []],
  [dataViewByteLengthGetter, []],
  [weakMapHas, [WEAK_PROBE]],
  [weakSetHas, [WEAK_PROBE]],
  [numberValueOf, []],
  [stringValueOf, []],
  [booleanValueOf, []],
  [symbolValueOf, []],
  [bigIntValueOf, []],
  [mapIterNext, []],
  [setIterNext, []],
  [genReturn, []],
];

const EXTRA_BRAND_PROBES = [
  [arrayIterNext, []],
  [stringIterNext, []],
  [regexpStrIterNext, []],
  [weakRefDeref, []],
  [finalizationUnregister, [WEAK_PROBE]],
  [urlspToString, []],
  [protoGetter('URL', 'href'), []],
  [protoGetter('DOMException', 'name'), []],
  [protoMethod('Headers', 'has'), ['x']],
  ...protoSymbolGetters('Headers'),
  [protoMethod('FormData', 'has'), ['x']],
  ...protoSymbolGetters('FormData'),
  [protoGetter('Response', 'status'), []],
  ...protoSymbolGetters('Response'),
  [protoGetter('Request', 'url'), []],
  ...protoSymbolGetters('Request'),
  [protoGetter('AbortController', 'signal'), []],
  [protoGetter('AbortSignal', 'aborted'), []],
  [protoGetter('Event', 'type'), []],
  [protoGetter('ReadableStream', 'locked'), []],
  [protoGetter('WritableStream', 'locked'), []],
  [protoGetter('TransformStream', 'readable'), []],
  [protoGetter('Blob', 'size'), []],
  [protoGetter('TextEncoder', 'encoding'), []],
  [protoGetter('TextDecoder', 'encoding'), []],
  [intlMethod('DateTimeFormat', 'resolvedOptions'), []],
  [intlMethod('NumberFormat', 'resolvedOptions'), []],
  [intlMethod('Collator', 'resolvedOptions'), []],
  [intlMethod('PluralRules', 'resolvedOptions'), []],
  [intlMethod('RelativeTimeFormat', 'resolvedOptions'), []],
  [intlMethod('ListFormat', 'resolvedOptions'), []],
  [intlMethod('Segmenter', 'resolvedOptions'), []],
  [intlMethod('DisplayNames', 'resolvedOptions'), []],
  [intlGetter('Locale', 'baseName'), []],
  [eventTargetRemoveListener, ['__knolo_probe__', NOOP]],
];

const SLOT_CLEARED_OBJECTS = new WeakSet();
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_SET_ADD = WeakSet.prototype.add;

function runWithZeroStackTrace(fn) {
  let saved;
  let changed = false;
  try {
    const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
    if (
      desc &&
      REFLECT_APPLY(HAS_OWN, desc, ['value']) &&
      REFLECT_APPLY(HAS_OWN, desc, ['writable']) &&
      desc.writable === true
    ) {
      saved = desc.value;
      if (saved !== 0) {
        Error.stackTraceLimit = 0;
        changed = true;
      }
    }
  } catch {
    /* non-writable/frozen Error.stackTraceLimit */
  }
  try {
    return fn();
  } finally {
    if (changed) {
      try {
        Error.stackTraceLimit = saved;
      } catch {
        /* ignore */
      }
    }
  }
}

function handlePromiseRejection(value) {
  try {
    const derived = REFLECT_APPLY(promiseThen, value, [NOOP, NOOP]);
    if (derived && typeof derived.catch === 'function') {
      derived.catch(NOOP);
    }
  } catch {
    /* not a native Promise */
  }
}

function hasOwn(value, key) {
  return REFLECT_APPLY(HAS_OWN, value, [key]);
}

function hasFallbackExoticBrand(value) {
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  if (typedArrayTagGetter) {
    try {
      if (REFLECT_APPLY(typedArrayTagGetter, value, []) !== undefined) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  try {
    const derived = REFLECT_APPLY(promiseThen, value, [NOOP, NOOP]);
    if (derived && typeof derived.catch === 'function') {
      derived.catch(NOOP);
    }
    return true;
  } catch {
    /* not a Promise */
  }
  for (const [probe, args] of FALLBACK_BRAND_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, args);
      return true;
    } catch {
      /* not this exotic brand */
    }
  }
  return false;
}

function hasExoticBrand(value) {
  try {
    if (ARRAY_BUFFER_IS_VIEW(value)) return true;
    if (hasOwn(value, Symbol.toStringTag) || Symbol.toStringTag in value) {
      return true;
    }
    for (const sym of INSTANCE_BRAND_SYMBOLS) {
      if (hasOwn(value, sym)) return true;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }

  let canCache = false;
  if (NODE_UTIL_TYPES !== undefined) {
    try {
      if (NODE_UTIL_TYPES.isPromise?.(value)) {
        handlePromiseRejection(value);
        return true;
      }
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isDate?.(value) ||
        NODE_UTIL_TYPES.isRegExp?.(value) ||
        NODE_UTIL_TYPES.isMap?.(value) ||
        NODE_UTIL_TYPES.isSet?.(value) ||
        NODE_UTIL_TYPES.isWeakMap?.(value) ||
        NODE_UTIL_TYPES.isWeakSet?.(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        NODE_UTIL_TYPES.isArrayBufferView?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        NODE_UTIL_TYPES.isKeyObject?.(value) ||
        NODE_UTIL_TYPES.isCryptoKey?.(value)
      ) {
        return true;
      }
      canCache = NODE_UTIL_TYPES.isProxy?.(value) === false;
    } catch {
      return true;
    }
  }

  if (canCache && REFLECT_APPLY(WEAK_SET_HAS, SLOT_CLEARED_OBJECTS, [value])) {
    return false;
  }

  const exotic = runWithZeroStackTrace(() => {
    if (NODE_UTIL_TYPES === undefined && hasFallbackExoticBrand(value)) {
      return true;
    }
    for (const [probe, args] of EXTRA_BRAND_PROBES) {
      if (!probe) continue;
      try {
        REFLECT_APPLY(probe, value, args);
        return true;
      } catch {
        /* not this exotic brand */
      }
    }
    return false;
  });

  if (exotic) return true;
  if (canCache) {
    REFLECT_APPLY(WEAK_SET_ADD, SLOT_CLEARED_OBJECTS, [value]);
  }
  return false;
}

const VALID_CATEGORIES = Object.freeze(
  Object.assign(
    Object.create(null),
    Object.fromEntries(KNOWLEDGE_CATEGORIES.map((category) => [category, true]))
  )
);

function isKnownCategory(value) {
  return typeof value === 'string' && hasOwn(VALID_CATEGORIES, value);
}

function isPlainOptionsObject(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasExoticBrand(value);
}

function ownValue(record, key) {
  try {
    return hasOwn(record, key) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

export function normalizeCategories(values, options = {}) {
  const opts = isPlainOptionsObject(options) ? options : {};
  const rawMin = ownValue(opts, 'min');
  const rawMax = ownValue(opts, 'max');
  const min = rawMin !== undefined ? rawMin : 1;
  const max = rawMax !== undefined ? rawMax : KNOWLEDGE_CATEGORIES.length;
  if (
    !Number.isSafeInteger(min) ||
    !Number.isSafeInteger(max) ||
    Object.is(min, -0) ||
    Object.is(max, -0) ||
    min < 0 ||
    min > KNOWLEDGE_CATEGORIES.length ||
    max < min
  ) {
    throw new RangeError(
      `Category bounds min and max must be integers with 0 <= min <= max and min <= ${KNOWLEDGE_CATEGORIES.length}.`
    );
  }
  if (values == null) return null;
  const invalidMessage = `--category must be one of ${KNOWLEDGE_CATEGORIES.join(', ')}.`;
  let isArrayValues;
  try {
    isArrayValues = ARRAY_IS_ARRAY(values);
  } catch {
    throw new Error(invalidMessage);
  }
  const seen = [];
  const seenMap = Object.create(null);
  if (isArrayValues) {
    let length;
    try {
      length = values.length;
    } catch {
      throw new Error(invalidMessage);
    }
    if (
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      Object.is(length, -0) ||
      length < 0 ||
      length > MAX_CATEGORY_INPUT_LENGTH
    ) {
      throw new Error(invalidMessage);
    }
    if (length > 0) {
      let hasFirst = false;
      let hasLast = false;
      try {
        hasFirst = hasOwn(values, 0);
        hasLast = hasOwn(values, length - 1);
      } catch {
        throw new Error(invalidMessage);
      }
      if (!hasFirst || !hasLast) {
        throw new Error(invalidMessage);
      }
    }
    for (let index = 0; index < length; index += 1) {
      let curLen;
      let present;
      let value;
      let afterLen;
      try {
        curLen = values.length;
        if (!Object.is(curLen, length)) {
          throw new Error(invalidMessage);
        }
        present = hasOwn(values, index);
        if (!present) {
          throw new Error(invalidMessage);
        }
        value = values[index];
        afterLen = values.length;
      } catch {
        throw new Error(invalidMessage);
      }
      if (!Object.is(afterLen, length) || !isKnownCategory(value)) {
        throw new Error(invalidMessage);
      }
      if (!hasOwn(seenMap, value)) {
        seenMap[value] = true;
        seen.push(value);
      }
    }
    let endLength;
    try {
      endLength = values.length;
    } catch {
      throw new Error(invalidMessage);
    }
    if (!Object.is(endLength, length)) {
      throw new Error(invalidMessage);
    }
  } else {
    if (!isKnownCategory(values)) {
      throw new Error(invalidMessage);
    }
    seen.push(values);
  }
  if (seen.length < min || seen.length > max) {
    throw new Error(`Choose ${min} to ${max} categories.`);
  }
  return seen;
}
