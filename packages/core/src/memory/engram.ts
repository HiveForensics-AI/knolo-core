import { normalize } from '../tokenize.js';
import { hasBuiltInSlot } from '../utils/builtin_slots.js';
import { normalizeMemoryLabel, validateMemoryLabels } from './label.js';

export type MemoryKind = string;

export type MemoryLinkV1 = {
  version: 1;
  id: string;
  from: string;
  to: string;
  relation: string;
  ts: number;
  actor: string;
  confidence?: number;
};

export type MemoryEngramV1 = {
  version: 1;
  id: string;
  kind: MemoryKind;
  text: string;
  labels: string[];
  namespace?: string;
  source?: string;
  importance?: number;
  confidence?: number;
  ts: number;
  actor: string;
  links: MemoryLinkV1[];
};

export type MemoryInputV1 = {
  kind: MemoryKind;
  text: string;
  labels?: string | readonly string[];
  namespace?: string;
  source?: string;
  importance?: number;
  confidence?: number;
  ts?: number;
  actor?: string;
};

export type MemoryProvenanceV1 = {
  ts?: number;
  actor?: string;
};

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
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
  return REFLECT_APPLY(OBJ_HAS_OWN, value, [key]);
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

function ownField<T extends object, K extends keyof T>(
  obj: T,
  key: K,
  errorMessage: string
): T[K] | undefined {
  try {
    return hasOwn(obj, key) ? obj[key] : undefined;
  } catch {
    throw new Error(errorMessage);
  }
}

function snapshotMemoryLabels(
  rawLabels: unknown
): string | string[] | null | undefined {
  if (
    rawLabels === undefined ||
    rawLabels === null ||
    typeof rawLabels === 'string'
  ) {
    return rawLabels;
  }
  let isArr = false;
  try {
    isArr = ARRAY_IS_ARRAY(rawLabels);
  } catch {
    isArr = false;
  }
  if (!isArr) {
    throw new Error('Memory labels must be a string or an array of strings.');
  }
  const arr = rawLabels as unknown[];
  let rawLen: unknown;
  try {
    rawLen = arr.length;
  } catch {
    throw new Error('Memory labels must be strings.');
  }
  if (
    typeof rawLen !== 'number' ||
    !Number.isSafeInteger(rawLen) ||
    rawLen < 0 ||
    Object.is(rawLen, -0)
  ) {
    throw new Error('Memory labels must be strings.');
  }
  const len: number = rawLen;
  if (len > 0) {
    let firstOwn = false;
    let lastOwn = false;
    try {
      firstOwn = hasOwn(arr, 0);
      lastOwn = hasOwn(arr, len - 1);
    } catch {
      throw new Error('Memory labels must be strings.');
    }
    if (!firstOwn || !lastOwn) {
      throw new Error('Memory labels must be strings.');
    }
  }
  const copied: string[] = [];
  for (let i = 0; i < len; i += 1) {
    let present = false;
    let item: unknown;
    let curLen: unknown;
    try {
      present = hasOwn(arr, i);
      item = present ? arr[i] : undefined;
      curLen = arr.length;
    } catch {
      throw new Error('Memory labels must be strings.');
    }
    if (!present || typeof item !== 'string') {
      throw new Error('Memory labels must be strings.');
    }
    if (!Object.is(curLen, len)) {
      throw new Error('Memory labels array length changed during validation.');
    }
    copied.push(item);
  }
  let finalLen: unknown;
  try {
    finalLen = arr.length;
  } catch {
    throw new Error('Memory labels array length changed during validation.');
  }
  if (!Object.is(finalLen, len)) {
    throw new Error('Memory labels array length changed during validation.');
  }
  return copied;
}

export function createMemoryId(
  input: Pick<MemoryEngramV1, 'kind' | 'text' | 'ts' | 'actor'>
): string {
  const errMsg = 'Memory id input must be an object.';
  if (!isPlainObject(input)) {
    throw new Error(errMsg);
  }
  const kind = normalizeMemoryKind(ownField(input, 'kind', errMsg) as string);
  if (!kind) {
    throw new Error('Memory kind must be a non-empty string.');
  }
  const rawText = ownField(input, 'text', errMsg) as string;
  if (!normalizeMemoryText(rawText)) {
    throw new Error('Memory text must be a non-empty string.');
  }
  const ts = normalizeMemoryTimestamp(ownField(input, 'ts', errMsg) as number);
  const actor = normalizeMemoryActor(
    ownField(input, 'actor', errMsg) as string
  );
  if (!actor) {
    throw new Error('Memory actor must be a non-empty string.');
  }
  const payload = [kind, normalizeMemoryTextForId(rawText), ts, actor].join(
    '\u0001'
  );
  return `mem_${hash64Hex(payload)}`;
}

export function normalizeMemoryInput(
  input: MemoryInputV1,
  provenance: MemoryProvenanceV1 = {}
): MemoryEngramV1 {
  const inputErr = 'Memory input must be an object.';
  const provErr = 'Memory provenance must be an object.';
  if (!isPlainObject(input)) {
    throw new Error(inputErr);
  }
  if (!isPlainObject(provenance)) {
    throw new Error(provErr);
  }
  const kind = normalizeMemoryKind(ownField(input, 'kind', inputErr) as string);
  if (!kind) {
    throw new Error('Memory kind must be a non-empty string.');
  }

  const text = normalizeMemoryText(ownField(input, 'text', inputErr) as string);
  if (!text) {
    throw new Error('Memory text must be a non-empty string.');
  }

  const ts = normalizeMemoryTimestamp(
    (ownField(input, 'ts', inputErr) ??
      ownField(provenance, 'ts', provErr) ??
      0) as number
  );
  const actor = normalizeMemoryActor(
    (ownField(input, 'actor', inputErr) ??
      ownField(provenance, 'actor', provErr) ??
      'cortex') as string
  );
  if (!actor) {
    throw new Error('Memory actor must be a non-empty string.');
  }
  const labelSnapshot = snapshotMemoryLabels(
    ownField(input, 'labels', inputErr)
  );
  const labels = validateMemoryLabels(labelSnapshot);
  const namespace = normalizeMemoryNamespace(
    ownField(input, 'namespace', inputErr) as string | undefined
  );
  const source = normalizeMemorySource(
    ownField(input, 'source', inputErr) as string | undefined
  );
  const importance = normalizeMemoryRatio(
    ownField(input, 'importance', inputErr) as number | undefined,
    'importance'
  );
  const confidence = normalizeMemoryRatio(
    ownField(input, 'confidence', inputErr) as number | undefined,
    'confidence'
  );

  return {
    version: 1,
    id: createMemoryId({ kind, text, ts, actor }),
    kind,
    text,
    labels,
    namespace,
    source,
    importance,
    confidence,
    ts,
    actor,
    links: [],
  };
}

// Also normalizes link relations (linkMemories and replayed link ops), so the
// error names both.
export function normalizeMemoryKind(kind: string): string {
  return normalize(memoryString(kind, 'kind or link relation'))
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeMemoryText(text: string): string {
  return memoryString(text, 'text').trim();
}

export function normalizeMemoryNamespace(
  namespace?: string
): string | undefined {
  const normalized = normalizeMemoryLabel(memoryString(namespace, 'namespace'));
  return normalized || undefined;
}

export function normalizeMemorySource(source?: string): string | undefined {
  const normalized = normalize(memoryString(source, 'source'))
    .replace(/\s+/g, ' ')
    .trim();
  return normalized || undefined;
}

export function normalizeMemoryActor(actor: string): string {
  return memoryString(actor, 'actor').replace(/\s+/g, ' ').trim();
}

export function normalizeMemoryTimestamp(ts: number): number {
  // No coercion: '12', true, null, [] and Date objects are not timestamps.
  if (typeof ts !== 'number' || !Number.isFinite(ts)) {
    throw new Error('Memory timestamp must be a finite number.');
  }
  return ts === 0 ? 0 : ts;
}

// A missing field stays empty so each caller keeps its own "non-empty" error.
// Any other non-string is rejected instead of becoming "[object Object]".
function memoryString(value: unknown, field: string): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new Error(`Memory ${field} must be a string.`);
  }
  return value;
}

function normalizeMemoryRatio(
  value: number | undefined,
  name: string
): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Number.isFinite(value)) {
    throw new Error(`Memory ${name} must be a finite number.`);
  }
  if (value <= 0) return 0;
  if (value > 1) return 1;
  return value;
}

function normalizeMemoryTextForId(text: string): string {
  const raw = memoryString(text, 'text');
  const normalized = normalize(raw).replace(/\s+/g, ' ').trim();
  if (normalized.length > 0) return normalized;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? `raw:${JSON.stringify(trimmed)}` : '';
}

function hash64Hex(input: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  for (const char of input) {
    hash ^= BigInt(char.codePointAt(0) ?? 0);
    hash = (hash * prime) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}
