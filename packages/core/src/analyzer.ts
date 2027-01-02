import { hasBuiltInSlot } from './utils/builtin_slots.js';
import { getTextEncoder } from './utils/utf8.js';
import { sha256Hex } from './utils/sha256.js';

export type AnalyzerProfile = {
  id:
    | 'knolo-analyzer/en-technical-v1'
    | 'knolo-analyzer/code-typescript-v1'
    | 'knolo-analyzer/multilingual-general-v1';
  version: 1;
  unicode: 'nfkd-diacritic-fold';
  identifier: 'split-punctuation-preserve-hyphen';
  exactToken: boolean;
  pathTokens: boolean;
};

export const ANALYZER_PROFILES: Readonly<
  Record<AnalyzerProfile['id'], Readonly<AnalyzerProfile>>
> = Object.freeze({
  'knolo-analyzer/en-technical-v1': Object.freeze({
    id: 'knolo-analyzer/en-technical-v1',
    version: 1,
    unicode: 'nfkd-diacritic-fold',
    identifier: 'split-punctuation-preserve-hyphen',
    exactToken: true,
    pathTokens: true,
  }),
  'knolo-analyzer/code-typescript-v1': Object.freeze({
    id: 'knolo-analyzer/code-typescript-v1',
    version: 1,
    unicode: 'nfkd-diacritic-fold',
    identifier: 'split-punctuation-preserve-hyphen',
    exactToken: true,
    pathTokens: true,
  }),
  'knolo-analyzer/multilingual-general-v1': Object.freeze({
    id: 'knolo-analyzer/multilingual-general-v1',
    version: 1,
    unicode: 'nfkd-diacritic-fold',
    identifier: 'split-punctuation-preserve-hyphen',
    exactToken: true,
    pathTokens: true,
  }),
});

const DEFAULT_ANALYZER_ID: AnalyzerProfile['id'] =
  'knolo-analyzer/en-technical-v1';
const ANALYZER_PROFILE_KEYS = Object.freeze([
  'id',
  'version',
  'unicode',
  'identifier',
  'exactToken',
  'pathTokens',
] as const);
const ANALYZER_PROFILE_KEY_SET: ReadonlySet<string> = new Set<string>(
  ANALYZER_PROFILE_KEYS
);

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_KEYS = Object.keys;
const FUNC_TO_STRING = Function.prototype.toString;
const NATIVE_OBJECT_CTOR_STR = Reflect.apply(FUNC_TO_STRING, Object, []);
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;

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

function isCrossRealmObjectPrototype(proto: object): boolean {
  try {
    if (OBJ_GET_PROTOTYPE_OF(proto) !== null) return false;
    if (hasOwn(proto, Symbol.toStringTag)) return false;
    const ctorDesc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(proto, 'constructor');
    if (!ctorDesc || !hasOwn(ctorDesc, 'value')) return false;
    const ctor = ctorDesc.value;
    if (typeof ctor !== 'function') return false;
    if ((ctor as { prototype?: unknown }).prototype !== proto) return false;
    return REFLECT_APPLY(FUNC_TO_STRING, ctor, []) === NATIVE_OBJECT_CTOR_STR;
  } catch {
    return false;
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ArrayBuffer.isView(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (
      proto !== Object.prototype &&
      proto !== null &&
      !isCrossRealmObjectPrototype(proto)
    ) {
      return false;
    }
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

function readOwnField(record: Record<string, unknown>, key: string): unknown {
  try {
    return hasOwn(record, key) ? record[key] : undefined;
  } catch {
    throw new Error('Invalid analyzer profile.');
  }
}

export function resolveAnalyzerProfile(
  id?: AnalyzerProfile['id']
): AnalyzerProfile {
  const resolvedId = id === undefined ? DEFAULT_ANALYZER_ID : id;
  if (
    typeof resolvedId !== 'string' ||
    !hasOwn(ANALYZER_PROFILES, resolvedId)
  ) {
    const label =
      typeof resolvedId === 'string'
        ? resolvedId
        : resolvedId === null
          ? 'null'
          : typeof resolvedId;
    throw new Error(`Unknown analyzer profile: ${label}.`);
  }
  return { ...ANALYZER_PROFILES[resolvedId as AnalyzerProfile['id']] };
}

export function analyzerProfileDigest(profile: AnalyzerProfile): string {
  if (!isPlainObject(profile)) {
    throw new Error('Invalid analyzer profile.');
  }
  let keys: string[];
  try {
    keys = OBJ_KEYS(profile);
  } catch {
    throw new Error('Invalid analyzer profile.');
  }
  if (
    keys.length !== ANALYZER_PROFILE_KEYS.length ||
    !keys.every((key) => ANALYZER_PROFILE_KEY_SET.has(key))
  ) {
    throw new Error('Invalid analyzer profile.');
  }
  const id = readOwnField(profile, 'id');
  const version = readOwnField(profile, 'version');
  const unicode = readOwnField(profile, 'unicode');
  const identifier = readOwnField(profile, 'identifier');
  const exactToken = readOwnField(profile, 'exactToken');
  const pathTokens = readOwnField(profile, 'pathTokens');
  if (
    typeof id !== 'string' ||
    !hasOwn(ANALYZER_PROFILES, id) ||
    !Object.is(version, 1) ||
    unicode !== 'nfkd-diacritic-fold' ||
    identifier !== 'split-punctuation-preserve-hyphen' ||
    typeof exactToken !== 'boolean' ||
    typeof pathTokens !== 'boolean'
  ) {
    throw new Error('Invalid analyzer profile.');
  }
  const canonical: AnalyzerProfile = {
    id: id as AnalyzerProfile['id'],
    version: 1,
    unicode,
    identifier,
    exactToken,
    pathTokens,
  };
  return `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(canonical)))}`;
}
