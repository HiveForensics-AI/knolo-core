/*
 * patch.ts
 *
 * Produces a compact, deterministic “context patch” from ranked hits.
 */

import type { Hit } from './query.js';

export type ContextPatch = {
  background: string[];
  snippets: Array<{ text: string; source?: string }>;
  definitions: Array<{ term: string; def: string; evidence?: number[] }>;
  facts: Array<{ s: string; p: string; o: string; evidence?: number[] }>;
};

const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_GET_OWN_PROPERTY_SYMBOLS = Object.getOwnPropertySymbols;
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const NOOP_BRAND = (): void => {};
const SENTINEL_TARGET: object = {};

type NodeUtilTypes = {
  isNativeError?: (v: unknown) => boolean;
  isDate?: (v: unknown) => boolean;
  isRegExp?: (v: unknown) => boolean;
  isMap?: (v: unknown) => boolean;
  isSet?: (v: unknown) => boolean;
  isWeakMap?: (v: unknown) => boolean;
  isWeakSet?: (v: unknown) => boolean;
  isPromise?: (v: unknown) => boolean;
  isAnyArrayBuffer?: (v: unknown) => boolean;
  isArrayBufferView?: (v: unknown) => boolean;
  isBoxedPrimitive?: (v: unknown) => boolean;
  isArgumentsObject?: (v: unknown) => boolean;
  isGeneratorObject?: (v: unknown) => boolean;
  isAsyncFunction?: (v: unknown) => boolean;
  isMapIterator?: (v: unknown) => boolean;
  isSetIterator?: (v: unknown) => boolean;
  isModuleNamespaceObject?: (v: unknown) => boolean;
  isExternal?: (v: unknown) => boolean;
  isCryptoKey?: (v: unknown) => boolean;
  isKeyObject?: (v: unknown) => boolean;
  isProxy?: (v: unknown) => boolean;
};

const NODE_UTIL_TYPES: NodeUtilTypes | undefined = (() => {
  try {
    const proc = (
      globalThis as {
        process?: {
          getBuiltinModule?: (id: string) => { types?: NodeUtilTypes };
        };
      }
    ).process;
    return typeof proc?.getBuiltinModule === 'function'
      ? proc.getBuiltinModule('node:util')?.types
      : undefined;
  } catch {
    return undefined;
  }
})();

function getGlobalCtor(name: string): { prototype?: object } | undefined {
  const val = (globalThis as Record<string, unknown>)[name];
  return typeof val === 'function'
    ? (val as { prototype?: object })
    : undefined;
}

function getProtoGetter(
  ctor: { prototype?: object } | undefined,
  prop: string
): ((this: unknown) => unknown) | undefined {
  if (!ctor?.prototype) return undefined;
  const fn = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ctor.prototype, prop)?.get;
  return typeof fn === 'function'
    ? (fn as (this: unknown) => unknown)
    : undefined;
}

function getProtoMethod(
  ctor: { prototype?: object } | undefined,
  prop: string
): ((this: unknown, ...args: unknown[]) => unknown) | undefined {
  if (!ctor?.prototype) return undefined;
  const fn = (ctor.prototype as Record<string, unknown>)[prop];
  return typeof fn === 'function'
    ? (fn as (this: unknown, ...args: unknown[]) => unknown)
    : undefined;
}

function collectProtoSymbolGetters(
  ctor: { prototype?: object } | undefined
): Array<(this: unknown) => unknown> {
  if (!ctor?.prototype) return [];
  const out: Array<(this: unknown) => unknown> = [];
  for (const sym of OBJ_GET_OWN_PROPERTY_SYMBOLS(ctor.prototype)) {
    const g = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(ctor.prototype, sym)?.get;
    if (typeof g === 'function') out.push(g as (this: unknown) => unknown);
  }
  return out;
}

const HOST_BRAND_SYMBOLS: symbol[] = (() => {
  const syms = new Set<symbol>();
  const makers: Array<() => object> = [
    () =>
      new (
        globalThis as unknown as { EventTarget: new () => object }
      ).EventTarget(),
    () =>
      new (globalThis as unknown as { FormData: new () => object }).FormData(),
    () =>
      new (
        globalThis as unknown as { Request: new (u: string) => object }
      ).Request('https://example.invalid'),
    () =>
      new (
        globalThis as unknown as { Response: new (b: string) => object }
      ).Response(''),
    () => {
      const MC = (
        globalThis as unknown as {
          MessageChannel: new () => {
            port1: object & { close: () => void };
            port2: { close: () => void };
          };
        }
      ).MessageChannel;
      const mc = new MC();
      try {
        return mc.port1;
      } finally {
        mc.port1.close();
        mc.port2.close();
      }
    },
  ];
  for (const make of makers) {
    try {
      for (const s of OBJ_GET_OWN_PROPERTY_SYMBOLS(make())) syms.add(s);
    } catch {
      /* unavailable */
    }
  }
  return [...syms];
})();

function getIntlMethod(
  name: string,
  method: string
): ((this: unknown) => unknown) | undefined {
  const intlObj = (globalThis as { Intl?: Record<string, unknown> }).Intl;
  const ctor = intlObj?.[name] as { prototype?: object } | undefined;
  return getProtoMethod(ctor, method);
}

function getIntlGetter(
  name: string,
  prop: string
): ((this: unknown) => unknown) | undefined {
  const intlObj = (globalThis as { Intl?: Record<string, unknown> }).Intl;
  const ctor = intlObj?.[name] as { prototype?: object } | undefined;
  return getProtoGetter(ctor, prop);
}

const ALWAYS_BRAND_PROBES: Array<
  [(this: unknown, ...args: unknown[]) => unknown, unknown[]]
> = (() => {
  const entries: Array<
    [((this: unknown, ...args: unknown[]) => unknown) | undefined, unknown[]]
  > = [
    [getProtoMethod(getGlobalCtor('WeakRef'), 'deref'), []],
    [
      getProtoMethod(getGlobalCtor('FinalizationRegistry'), 'unregister'),
      [SENTINEL_TARGET],
    ],
    [getProtoGetter(getGlobalCtor('URL'), 'href'), []],
    [getProtoMethod(getGlobalCtor('URLSearchParams'), 'has'), ['x']],
    [getProtoGetter(getGlobalCtor('AbortSignal'), 'aborted'), []],
    [getProtoGetter(getGlobalCtor('AbortController'), 'signal'), []],
    [getProtoGetter(getGlobalCtor('Blob'), 'size'), []],
    [getProtoMethod(getGlobalCtor('Headers'), 'has'), ['x']],
    [getProtoMethod(getGlobalCtor('FormData'), 'has'), ['x']],
    [getProtoGetter(getGlobalCtor('Request'), 'url'), []],
    [getProtoGetter(getGlobalCtor('Response'), 'status'), []],
    [getProtoGetter(getGlobalCtor('TextEncoder'), 'encoding'), []],
    [getProtoGetter(getGlobalCtor('TextDecoder'), 'encoding'), []],
    [getProtoGetter(getGlobalCtor('DOMException'), 'name'), []],
    [getProtoGetter(getGlobalCtor('ReadableStream'), 'locked'), []],
    [getProtoGetter(getGlobalCtor('WritableStream'), 'locked'), []],
    [getProtoGetter(getGlobalCtor('TransformStream'), 'readable'), []],
    [getProtoGetter(getGlobalCtor('Event'), 'type'), []],
    [getProtoGetter(getGlobalCtor('MessageChannel'), 'port1'), []],
    [getProtoGetter(getGlobalCtor('BroadcastChannel'), 'name'), []],
    [getIntlMethod('Collator', 'resolvedOptions'), []],
    [getIntlMethod('DateTimeFormat', 'resolvedOptions'), []],
    [getIntlMethod('DisplayNames', 'resolvedOptions'), []],
    [getIntlMethod('DurationFormat', 'resolvedOptions'), []],
    [getIntlMethod('ListFormat', 'resolvedOptions'), []],
    [getIntlGetter('Locale', 'baseName'), []],
    [getIntlMethod('NumberFormat', 'resolvedOptions'), []],
    [getIntlMethod('PluralRules', 'resolvedOptions'), []],
    [getIntlMethod('RelativeTimeFormat', 'resolvedOptions'), []],
    [getIntlMethod('Segmenter', 'resolvedOptions'), []],
    [
      (
        OBJ_GET_PROTOTYPE_OF([][Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF(''[Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF(''.matchAll(/a/g)) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
  ];
  for (const getter of collectProtoSymbolGetters(getGlobalCtor('Headers'))) {
    entries.push([getter, []]);
  }
  return entries.filter(
    (
      item
    ): item is [(this: unknown, ...args: unknown[]) => unknown, unknown[]] =>
      typeof item[0] === 'function'
  );
})();

const FALLBACK_CORE_PROBES: Array<
  [(this: unknown, ...args: unknown[]) => unknown, unknown[]]
> = (() => {
  const entries: Array<
    [((this: unknown, ...args: unknown[]) => unknown) | undefined, unknown[]]
  > = [
    [getProtoMethod(Date, 'valueOf'), []],
    [getProtoGetter(RegExp, 'source'), []],
    [getProtoGetter(Map, 'size'), []],
    [getProtoGetter(Set, 'size'), []],
    [getProtoMethod(WeakMap, 'has'), [SENTINEL_TARGET]],
    [getProtoMethod(WeakSet, 'has'), [SENTINEL_TARGET]],
    [getProtoMethod(Promise, 'then'), [NOOP_BRAND, NOOP_BRAND]],
    [getProtoGetter(ArrayBuffer, 'byteLength'), []],
    [getProtoGetter(getGlobalCtor('SharedArrayBuffer'), 'byteLength'), []],
    [getProtoGetter(DataView, 'byteLength'), []],
    [getProtoMethod(Boolean, 'valueOf'), []],
    [getProtoMethod(Number, 'valueOf'), []],
    [getProtoMethod(String, 'valueOf'), []],
    [getProtoMethod(Symbol, 'valueOf'), []],
    [getProtoMethod(getGlobalCtor('BigInt'), 'valueOf'), []],
    [
      (
        OBJ_GET_PROTOTYPE_OF(new Map()[Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF(new Set()[Symbol.iterator]()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
    [
      (
        OBJ_GET_PROTOTYPE_OF((function* () {})()) as {
          next?: (this: unknown) => unknown;
        } | null
      )?.next,
      [],
    ],
  ];
  return entries.filter(
    (
      item
    ): item is [(this: unknown, ...args: unknown[]) => unknown, unknown[]] =>
      typeof item[0] === 'function'
  );
})();

const TYPED_ARRAY_TAG_BRAND = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  OBJ_GET_PROTOTYPE_OF(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

const SLOT_CLEARED_OBJECTS = new WeakSet<object>();

function withSuppressedStackTrace<T>(fn: () => T): T {
  const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(Error, 'stackTraceLimit');
  if (!desc || desc.writable !== true || typeof desc.value !== 'number') {
    return fn();
  }
  const prev = desc.value;
  try {
    (Error as { stackTraceLimit: number }).stackTraceLimit = 0;
    return fn();
  } finally {
    try {
      (Error as { stackTraceLimit: number }).stackTraceLimit = prev;
    } catch {
      /* ignore */
    }
  }
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  const canCache =
    NODE_UTIL_TYPES !== undefined && NODE_UTIL_TYPES.isProxy?.(value) === false;
  if (canCache && SLOT_CLEARED_OBJECTS.has(value)) return false;

  try {
    for (let i = 0; i < HOST_BRAND_SYMBOLS.length; i += 1) {
      if (REFLECT_APPLY(OBJ_HAS_OWN, value, [HOST_BRAND_SYMBOLS[i]])) {
        return true;
      }
    }
  } catch {
    return true;
  }

  if (NODE_UTIL_TYPES !== undefined) {
    try {
      if (
        NODE_UTIL_TYPES.isNativeError?.(value) ||
        NODE_UTIL_TYPES.isDate?.(value) ||
        NODE_UTIL_TYPES.isRegExp?.(value) ||
        NODE_UTIL_TYPES.isMap?.(value) ||
        NODE_UTIL_TYPES.isSet?.(value) ||
        NODE_UTIL_TYPES.isWeakMap?.(value) ||
        NODE_UTIL_TYPES.isWeakSet?.(value) ||
        NODE_UTIL_TYPES.isPromise?.(value) ||
        NODE_UTIL_TYPES.isAnyArrayBuffer?.(value) ||
        NODE_UTIL_TYPES.isArrayBufferView?.(value) ||
        NODE_UTIL_TYPES.isBoxedPrimitive?.(value) ||
        NODE_UTIL_TYPES.isArgumentsObject?.(value) ||
        NODE_UTIL_TYPES.isGeneratorObject?.(value) ||
        NODE_UTIL_TYPES.isAsyncFunction?.(value) ||
        NODE_UTIL_TYPES.isMapIterator?.(value) ||
        NODE_UTIL_TYPES.isSetIterator?.(value) ||
        NODE_UTIL_TYPES.isModuleNamespaceObject?.(value) ||
        NODE_UTIL_TYPES.isExternal?.(value) ||
        (OBJ_GET_OWN_PROPERTY_SYMBOLS(value).length > 0 &&
          (NODE_UTIL_TYPES.isCryptoKey?.(value) ||
            NODE_UTIL_TYPES.isKeyObject?.(value)))
      ) {
        return true;
      }
    } catch {
      return true;
    }
  } else {
    try {
      if (value instanceof Error || ArrayBuffer.isView(value)) return true;
    } catch {
      return true;
    }
    if (TYPED_ARRAY_TAG_BRAND) {
      try {
        if (REFLECT_APPLY(TYPED_ARRAY_TAG_BRAND, value, []) !== undefined) {
          return true;
        }
      } catch {
        /* not TypedArray */
      }
    }
  }

  const matched = withSuppressedStackTrace(() => {
    if (NODE_UTIL_TYPES === undefined) {
      for (let i = 0; i < FALLBACK_CORE_PROBES.length; i += 1) {
        const [fn, args] = FALLBACK_CORE_PROBES[i];
        try {
          REFLECT_APPLY(fn, value, args);
          return true;
        } catch {
          /* not this built-in */
        }
      }
    }
    for (let i = 0; i < ALWAYS_BRAND_PROBES.length; i += 1) {
      const [fn, args] = ALWAYS_BRAND_PROBES[i];
      try {
        REFLECT_APPLY(fn, value, args);
        return true;
      } catch {
        /* not this built-in */
      }
    }
    return false;
  });
  if (matched) return true;
  if (canCache) SLOT_CLEARED_OBJECTS.add(value);
  return false;
}

function isPlainObjectCore(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  let proto: unknown;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    proto = OBJ_GET_PROTOTYPE_OF(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasBuiltinBrand(value);
}

function readOwnFieldSingle(
  obj: object,
  key: PropertyKey,
  errMsg: string
): { present: boolean; value: unknown } {
  let desc: PropertyDescriptor | undefined;
  try {
    desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(obj, key);
  } catch {
    throw new TypeError(errMsg);
  }
  if (!desc) return { present: false, value: undefined };
  try {
    const value =
      'get' in desc
        ? typeof desc.get === 'function'
          ? REFLECT_APPLY(desc.get, obj, [])
          : undefined
        : desc.value;
    return { present: true, value };
  } catch {
    throw new TypeError(errMsg);
  }
}

function readLength(hits: unknown[]): number {
  let len: unknown;
  try {
    len = hits.length;
  } catch {
    throw new TypeError('Context patch hits array length read failed.');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new TypeError('Context patch hits array has invalid length.');
  }
  return len;
}

function assertLengthUnchanged(hits: unknown[], expected: number): void {
  let current: unknown;
  try {
    current = hits.length;
  } catch {
    throw new TypeError('Context patch hits array mutated during traversal.');
  }
  if (!Object.is(current, expected)) {
    throw new TypeError('Context patch hits array mutated during traversal.');
  }
}

export function makeContextPatch(
  hits: Hit[],
  opts: { budget?: 'mini' | 'small' | 'full' } = {}
): ContextPatch {
  let isHitsArr = false;
  try {
    isHitsArr = ARRAY_IS_ARRAY(hits);
  } catch {
    throw new TypeError('Context patch hits must be an array.');
  }
  if (!isHitsArr) {
    throw new TypeError('Context patch hits must be an array.');
  }
  if (!isPlainObjectCore(opts)) {
    throw new TypeError('Context patch options must be a plain object.');
  }
  const budgetField = readOwnFieldSingle(
    opts,
    'budget',
    'Context patch options must be a plain object.'
  );
  const rawBudget = budgetField.present ? budgetField.value : undefined;
  const budget = rawBudget === undefined ? 'small' : rawBudget;
  const limits = {
    mini: { snippets: 3, chars: 240 },
    small: { snippets: 6, chars: 420 },
    full: { snippets: 10, chars: 900 },
  } as const;
  if (
    typeof budget !== 'string' ||
    !REFLECT_APPLY(OBJ_HAS_OWN, limits, [budget])
  ) {
    const label =
      typeof budget === 'string'
        ? budget
        : budget === null
          ? 'null'
          : typeof budget;
    throw new Error(`Unknown context patch budget: ${label}.`);
  }
  const limit = limits[budget as keyof typeof limits];
  const hitLength = readLength(hits);
  const count = Math.min(hitLength, limit.snippets);
  const snippets: Array<{ text: string; source?: string }> = [];
  for (let i = 0; i < count; i++) {
    assertLengthUnchanged(hits, hitLength);
    const hitField = readOwnFieldSingle(
      hits,
      String(i),
      'Context patch hit read failed.'
    );
    if (!hitField.present) {
      throw new TypeError('Context patch hits must not contain sparse holes.');
    }
    const h = hitField.value;
    assertLengthUnchanged(hits, hitLength);
    let text: unknown;
    if (isPlainObjectCore(h)) {
      const textField = readOwnFieldSingle(
        h,
        'text',
        'Context patch hit text read failed.'
      );
      text = textField.present ? textField.value : undefined;
    }
    assertLengthUnchanged(hits, hitLength);
    if (typeof text !== 'string') {
      throw new TypeError(
        'Each context patch hit must be a plain object with own string text.'
      );
    }
    const sourceField = readOwnFieldSingle(
      h as object,
      'source',
      'Context patch hit source read failed.'
    );
    const source = sourceField.present ? sourceField.value : undefined;
    assertLengthUnchanged(hits, hitLength);
    if (source !== undefined && typeof source !== 'string') {
      throw new TypeError(
        'Context patch hit source must be a string when provided.'
      );
    }
    snippets.push({
      text: truncate(text, limit.chars),
      source,
    });
  }
  assertLengthUnchanged(hits, hitLength);
  // Build background summary from first two snippets by extracting first sentence
  const background = snippets.slice(0, 2).map((s) => firstSentence(s.text));
  return {
    background,
    snippets,
    definitions: [],
    facts: [],
  };
}

function firstSentence(text: string): string {
  const m = text.match(/^(.{10,200}?[.!?])\s/);
  if (m) return m[1];
  return prefix(text, 160);
}

function truncate(text: string, maxChars: number): string {
  return text.length > maxChars ? prefix(text, maxChars) + '…' : text;
}

// Keep the UTF-16 budget, backing up only if the cut splits a surrogate pair.
function prefix(text: string, end: number): string {
  if (text.length <= end) return text;
  const before = text.charCodeAt(end - 1);
  const after = text.charCodeAt(end);
  const splitsPair =
    before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
  return text.slice(0, splitsPair ? end - 1 : end);
}
