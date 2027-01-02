import { createHash } from 'node:crypto';
import { types as UTIL_TYPES } from 'node:util';

const IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const REFLECT_APPLY = Reflect.apply;
const NOOP = () => {};
const PROBE_TOKEN = {};
const MAX_ARRAY_LENGTH = 1_000_000;

function isArraySafe(value) {
  try {
    return IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasOwnSafe(obj, key) {
  try {
    return REFLECT_APPLY(HAS_OWN, obj, [key]);
  } catch {
    return false;
  }
}

function ownProp(obj, key) {
  try {
    if (!REFLECT_APPLY(HAS_OWN, obj, [key])) return undefined;
    return obj[key];
  } catch {
    return undefined;
  }
}

function snapshotDenseArray(value, message) {
  if (!isArraySafe(value)) {
    throw new TypeError(message);
  }
  let len;
  try {
    len = value.length;
  } catch {
    throw new TypeError(message);
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    Object.is(len, -0) ||
    len < 0 ||
    len > MAX_ARRAY_LENGTH
  ) {
    throw new RangeError(`${message} (invalid array length).`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    if (!hasOwnSafe(value, i)) {
      throw new TypeError(`${message} (sparse array).`);
    }
    let item;
    try {
      item = value[i];
    } catch {
      throw new TypeError(message);
    }
    out.push(item);
  }
  let endLen;
  try {
    endLen = value.length;
  } catch {
    throw new TypeError(message);
  }
  if (!Object.is(endLen, len)) {
    throw new TypeError(`${message} (array mutated during read).`);
  }
  return out;
}

const BRAND_SYMBOLS = (() => {
  const set = new Set();
  const factories = [
    () => typeof EventTarget === 'function' && new EventTarget(),
    () => typeof AbortController === 'function' && new AbortController(),
    () => typeof AbortController === 'function' && new AbortController().signal,
    () => typeof Headers === 'function' && new Headers(),
    () => typeof FormData === 'function' && new FormData(),
    () => typeof Response === 'function' && new Response(),
    () => typeof Request === 'function' && new Request('https://example.com'),
    () => typeof Event === 'function' && new Event('x'),
    () => typeof Blob === 'function' && new Blob([]),
    () => typeof ReadableStream === 'function' && new ReadableStream(),
    () => typeof WritableStream === 'function' && new WritableStream(),
    () => typeof TransformStream === 'function' && new TransformStream(),
    () => typeof TextEncoder === 'function' && new TextEncoder(),
    () => typeof TextDecoder === 'function' && new TextDecoder(),
    () => typeof URL === 'function' && new URL('https://example.com'),
    () => typeof URLSearchParams === 'function' && new URLSearchParams(),
  ];
  for (const make of factories) {
    try {
      const inst = make();
      if (inst && typeof inst === 'object') {
        for (const sym of Object.getOwnPropertySymbols(inst)) {
          set.add(sym);
        }
      }
    } catch {}
  }
  return [...set];
})();

function getProtoGetter(ctor, prop) {
  try {
    return typeof ctor === 'function'
      ? Object.getOwnPropertyDescriptor(ctor.prototype, prop)?.get
      : undefined;
  } catch {
    return undefined;
  }
}

function getProtoMethod(ctor, prop) {
  try {
    const fn = typeof ctor === 'function' ? ctor.prototype?.[prop] : undefined;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
}

const EXOTIC_PROBES = (() => {
  const probes = [
    [
      getProtoMethod(
        typeof WeakRef === 'function' ? WeakRef : undefined,
        'deref'
      ),
      [],
    ],
    [
      getProtoMethod(
        typeof FinalizationRegistry === 'function'
          ? FinalizationRegistry
          : undefined,
        'unregister'
      ),
      [PROBE_TOKEN],
    ],
    [getProtoGetter(typeof URL === 'function' ? URL : undefined, 'href'), []],
    [
      getProtoMethod(
        typeof URLSearchParams === 'function' ? URLSearchParams : undefined,
        'has'
      ),
      [''],
    ],
    [
      getProtoGetter(typeof Event === 'function' ? Event : undefined, 'type'),
      [],
    ],
    [
      getProtoMethod(
        typeof EventTarget === 'function' ? EventTarget : undefined,
        'removeEventListener'
      ),
      ['__knolo_probe__', NOOP],
    ],
    [
      getProtoGetter(
        typeof AbortController === 'function' ? AbortController : undefined,
        'signal'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof AbortSignal === 'function' ? AbortSignal : undefined,
        'aborted'
      ),
      [],
    ],
    [getProtoGetter(typeof Blob === 'function' ? Blob : undefined, 'size'), []],
    [
      getProtoGetter(
        typeof TextEncoder === 'function' ? TextEncoder : undefined,
        'encoding'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof TextDecoder === 'function' ? TextDecoder : undefined,
        'encoding'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof ReadableStream === 'function' ? ReadableStream : undefined,
        'locked'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof WritableStream === 'function' ? WritableStream : undefined,
        'locked'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof TransformStream === 'function' ? TransformStream : undefined,
        'readable'
      ),
      [],
    ],
    [
      getProtoMethod(
        typeof Headers === 'function' ? Headers : undefined,
        'has'
      ),
      ['x'],
    ],
    [
      getProtoMethod(
        typeof FormData === 'function' ? FormData : undefined,
        'has'
      ),
      ['x'],
    ],
    [
      getProtoGetter(
        typeof Response === 'function' ? Response : undefined,
        'status'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof Request === 'function' ? Request : undefined,
        'url'
      ),
      [],
    ],
    [
      getProtoGetter(
        typeof DOMException === 'function' ? DOMException : undefined,
        'name'
      ),
      [],
    ],
    [getProtoMethod(Intl?.DateTimeFormat, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.NumberFormat, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.Collator, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.PluralRules, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.RelativeTimeFormat, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.ListFormat, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.Segmenter, 'resolvedOptions'), []],
    [getProtoMethod(Intl?.DisplayNames, 'resolvedOptions'), []],
    [getProtoGetter(Intl?.Locale, 'baseName'), []],
    [
      (() => {
        try {
          return OBJ_GET_PROTO([][Symbol.iterator]()).next;
        } catch {
          return undefined;
        }
      })(),
      [],
    ],
    [
      (() => {
        try {
          return OBJ_GET_PROTO(''[Symbol.iterator]()).next;
        } catch {
          return undefined;
        }
      })(),
      [],
    ],
    [
      (() => {
        try {
          return OBJ_GET_PROTO('a'.matchAll(/a/g)).next;
        } catch {
          return undefined;
        }
      })(),
      [],
    ],
  ];
  if (typeof Headers === 'function') {
    try {
      for (const sym of Object.getOwnPropertySymbols(Headers.prototype)) {
        const getter = Object.getOwnPropertyDescriptor(
          Headers.prototype,
          sym
        )?.get;
        if (typeof getter === 'function') {
          let throwsOnPlain = false;
          try {
            REFLECT_APPLY(getter, {}, []);
          } catch {
            throwsOnPlain = true;
          }
          if (throwsOnPlain) probes.push([getter, []]);
        }
      }
    } catch {}
  }
  return probes.filter(([fn]) => typeof fn === 'function');
})();

const CLEARED_PLAIN_OBJECTS = new WeakSet();

function hasExoticBrand(value) {
  if (
    UTIL_TYPES.isNativeError(value) ||
    UTIL_TYPES.isDate(value) ||
    UTIL_TYPES.isMap(value) ||
    UTIL_TYPES.isSet(value) ||
    UTIL_TYPES.isRegExp(value) ||
    UTIL_TYPES.isPromise(value) ||
    UTIL_TYPES.isWeakMap(value) ||
    UTIL_TYPES.isWeakSet(value) ||
    UTIL_TYPES.isBoxedPrimitive(value) ||
    UTIL_TYPES.isArrayBuffer(value) ||
    UTIL_TYPES.isSharedArrayBuffer(value) ||
    UTIL_TYPES.isDataView(value) ||
    UTIL_TYPES.isTypedArray(value) ||
    UTIL_TYPES.isArgumentsObject(value) ||
    UTIL_TYPES.isGeneratorObject(value) ||
    UTIL_TYPES.isMapIterator(value) ||
    UTIL_TYPES.isSetIterator(value) ||
    UTIL_TYPES.isModuleNamespaceObject(value) ||
    UTIL_TYPES.isExternal(value) ||
    (typeof UTIL_TYPES.isKeyObject === 'function' &&
      UTIL_TYPES.isKeyObject(value)) ||
    (typeof UTIL_TYPES.isCryptoKey === 'function' &&
      UTIL_TYPES.isCryptoKey(value))
  ) {
    return true;
  }
  for (let i = 0; i < BRAND_SYMBOLS.length; i += 1) {
    if (REFLECT_APPLY(HAS_OWN, value, [BRAND_SYMBOLS[i]])) return true;
  }
  const desc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  const canSuppress = Boolean(desc && desc.writable);
  const prevLimit = canSuppress ? Error.stackTraceLimit : undefined;
  if (canSuppress) Error.stackTraceLimit = 0;
  try {
    for (let i = 0; i < EXOTIC_PROBES.length; i += 1) {
      const [fn, args] = EXOTIC_PROBES[i];
      try {
        REFLECT_APPLY(fn, value, args);
        return true;
      } catch {}
    }
  } finally {
    if (canSuppress) Error.stackTraceLimit = prevLimit;
  }
  return false;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  try {
    if (IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    const isProxy = UTIL_TYPES.isProxy(value);
    if (!isProxy && CLEARED_PLAIN_OBJECTS.has(value)) return true;
    if (hasExoticBrand(value)) return false;
    if (!isProxy) CLEARED_PLAIN_OBJECTS.add(value);
    return true;
  } catch {
    return false;
  }
}

const MAX_DEPTH = 128;

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function canonicalizeInner(value, seen, depth) {
  if (depth > MAX_DEPTH) {
    throw new RangeError(`canonicalize nesting depth exceeded ${MAX_DEPTH}.`);
  }
  if (value === null || value === undefined) return 'null';
  const kind = typeof value;
  if (kind === 'boolean' || kind === 'string') return JSON.stringify(value);
  if (kind === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError('canonicalize rejects non-finite numbers.');
    }
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (kind !== 'object') {
    throw new TypeError(`canonicalize rejects unsupported type: ${kind}.`);
  }
  if (seen.has(value)) {
    throw new TypeError('canonicalize rejects circular references.');
  }
  seen.add(value);
  try {
    if (isArraySafe(value)) {
      let len;
      try {
        len = value.length;
      } catch {
        throw new TypeError('canonicalize failed to read array length.');
      }
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        Object.is(len, -0) ||
        len < 0 ||
        len > MAX_ARRAY_LENGTH
      ) {
        throw new RangeError('canonicalize rejects invalid array length.');
      }
      const out = [];
      for (let i = 0; i < len; i += 1) {
        if (!hasOwnSafe(value, i)) {
          throw new TypeError('canonicalize rejects sparse arrays.');
        }
        let item;
        try {
          item = value[i];
        } catch {
          throw new TypeError('canonicalize failed to read array element.');
        }
        out.push(canonicalizeInner(item, seen, depth + 1));
      }
      let endLen;
      try {
        endLen = value.length;
      } catch {
        throw new TypeError('canonicalize failed to read array length.');
      }
      if (!Object.is(endLen, len)) {
        throw new TypeError('canonicalize detected array mutation.');
      }
      return `[${out.join(',')}]`;
    }
    if (!isPlainObject(value)) {
      throw new TypeError(
        'canonicalize rejects non-plain or exotic built-in objects.'
      );
    }
    let keys;
    try {
      keys = OBJ_KEYS(value).sort(compareCodeUnit);
    } catch {
      throw new TypeError('canonicalize failed to enumerate object keys.');
    }
    const parts = [];
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (!hasOwnSafe(value, key)) continue;
      let propVal;
      try {
        propVal = value[key];
      } catch {
        throw new TypeError('canonicalize failed to read object property.');
      }
      parts.push(
        `${JSON.stringify(key)}:${canonicalizeInner(propVal, seen, depth + 1)}`
      );
    }
    return `{${parts.join(',')}}`;
  } finally {
    seen.delete(value);
  }
}

function canonicalize(value) {
  return canonicalizeInner(value, new Set(), 0);
}

/** Research-only digest. This does not modify V5 state roots. */
export function semanticArtifactRoot(artifact) {
  const canonical = canonicalize(artifact);
  const root = `sha256-${createHash('sha256').update(canonical).digest('hex')}`;
  return { root, canonical };
}

export function sha256Text(text) {
  if (typeof text !== 'string') {
    throw new TypeError('sha256Text requires a string.');
  }
  return `sha256-${createHash('sha256').update(text).digest('hex')}`;
}
