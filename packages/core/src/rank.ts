/*
 * rank.ts
 * BM25L ranker with optional heading/phrase boosts and a proximity bonus hook.
 */

export type RankOptions = {
  k1?: number;
  b?: number;
  headingBoost?: number;
  phraseBoost?: number;
  proximityBonus?: (cand: {
    tf: Map<number, number>;
    pos?: Map<number, number[]>;
    hasPhrase?: boolean;
    headingScore?: number;
    fieldScore?: number;
  }) => number;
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

function ownOption(
  obj: Record<string, unknown> | undefined,
  key: string
): unknown {
  if (!obj) return undefined;
  try {
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(obj, key);
    if (!desc) return undefined;
    return 'get' in desc
      ? typeof desc.get === 'function'
        ? REFLECT_APPLY(desc.get, obj, [])
        : undefined
      : desc.value;
  } catch {
    return undefined;
  }
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

function ownLengthAt(lens: number[] | undefined, bid: number): unknown {
  if (!lens) return undefined;
  try {
    const desc = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(lens, String(bid));
    if (!desc) return undefined;
    return 'get' in desc
      ? typeof desc.get === 'function'
        ? REFLECT_APPLY(desc.get, lens, [])
        : undefined
      : desc.value;
  } catch {
    return undefined;
  }
}

function isNonNegativeFinite(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

export function rankBM25L(
  candidates: Map<
    number,
    {
      tf: Map<number, number>;
      pos?: Map<number, number[]>;
      hasPhrase?: boolean;
      headingScore?: number;
      fieldScore?: number;
    }
  >,
  avgLen: number,
  docCount: number,
  dfs: Map<number, number>,
  blockTokenLens?: number[],
  opts: RankOptions = {}
): Array<{ blockId: number; score: number }> {
  const safeOpts = isPlainObjectCore(opts) ? opts : undefined;
  const safeLens = safeIsArray(blockTokenLens) ? blockTokenLens : undefined;
  const rawK1 = ownOption(safeOpts, 'k1');
  const rawB = ownOption(safeOpts, 'b');
  const rawHeadingBoost = ownOption(safeOpts, 'headingBoost');
  const rawPhraseBoost = ownOption(safeOpts, 'phraseBoost');
  const rawProximityBonus = ownOption(safeOpts, 'proximityBonus');

  const k1 = isNonNegativeFinite(rawK1) ? rawK1 : 1.5;
  const b = isNonNegativeFinite(rawB) && rawB <= 1 ? rawB : 0.75;
  const headingBoost = isNonNegativeFinite(rawHeadingBoost)
    ? rawHeadingBoost
    : 0.3;
  const phraseBoost = isNonNegativeFinite(rawPhraseBoost)
    ? rawPhraseBoost
    : 0.6;
  const proximityBonus =
    typeof rawProximityBonus === 'function'
      ? (rawProximityBonus as NonNullable<RankOptions['proximityBonus']>)
      : undefined;
  const safeAvgLen = Number.isFinite(avgLen) && avgLen > 0 ? avgLen : 1;
  const safeDocCount = Number.isFinite(docCount) && docCount > 0 ? docCount : 0;

  const results: Array<{ blockId: number; score: number }> = [];
  for (const [bid, data] of candidates) {
    const rawLen = ownLengthAt(safeLens, bid);
    let len: number;
    if (isNonNegativeFinite(rawLen)) {
      len = rawLen;
    } else {
      let sum = 0;
      for (const tf of data.tf.values()) {
        if (typeof tf === 'number' && Number.isFinite(tf) && tf > 0) {
          sum += tf;
        }
      }
      len = Number.isFinite(sum) && sum > 0 ? sum : 1;
    }
    let score = 0;
    for (const [tid, tf] of data.tf) {
      if (typeof tf !== 'number' || !Number.isFinite(tf) || tf <= 0) continue;
      const rawDf = dfs.get(tid) ?? 0;
      const df = Math.min(
        Math.max(0, Number.isFinite(rawDf) ? rawDf : 0),
        safeDocCount
      );
      const idf = Math.log(1 + (safeDocCount - df + 0.5) / (df + 0.5));
      const lengthNorm = k1 * (1 - b + b * (len / safeAvgLen));
      const normFactor = lengthNorm / tf;
      if (!Number.isFinite(normFactor) || normFactor < 0) continue;
      // V4 receipts hash the scores, so rounding must not change between
      // releases. Keep this form of the fraction and use the equivalent one
      // only where a huge frequency overflows it.
      const numer = tf * (k1 + 1);
      const denom = tf + lengthNorm;
      const termScore =
        Number.isFinite(numer) && Number.isFinite(denom)
          ? numer / denom
          : (k1 + 1) / (1 + normFactor);
      if (!Number.isFinite(termScore)) continue;
      score += idf * termScore;
    }
    if (proximityBonus) {
      const bonus = proximityBonus(data);
      if (typeof bonus === 'number' && Number.isFinite(bonus) && bonus >= 0)
        score *= bonus;
    }
    if (data.hasPhrase) score *= 1 + phraseBoost;
    if (
      typeof data.headingScore === 'number' &&
      Number.isFinite(data.headingScore) &&
      data.headingScore > 0
    ) {
      score *= 1 + headingBoost * data.headingScore;
    }
    if (
      typeof data.fieldScore === 'number' &&
      Number.isFinite(data.fieldScore) &&
      data.fieldScore > 0
    ) {
      const clampedField = Math.min(1, data.fieldScore);
      score *= 1 + 0.2 * clampedField;
      // A v4 field can contain terms that are intentionally absent from the
      // body lexicon. Keep those grounded matches above zero so they remain
      // meaningful candidates instead of becoming score-zero hits.
      score += 0.2 * clampedField;
    }

    const finalScore = Number.isFinite(score) ? (score === 0 ? 0 : score) : 0;
    results.push({ blockId: bid, score: finalScore });
  }
  results.sort((a, b2) => b2.score - a.score || a.blockId - b2.blockId);
  return results;
}
