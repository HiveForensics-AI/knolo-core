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

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;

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
  Symbol.toStringTag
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
const ERROR_IS_ERROR =
  typeof (Error as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};

function hasBuiltinBrand(value: object): boolean {
  if (ERROR_IS_ERROR) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  if (value instanceof Error) return true;
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(DATE_GET_TIME, value, []);
    return true;
  } catch {
    /* not Date */
  }
  try {
    REFLECT_APPLY(MAP_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Map */
  }
  try {
    REFLECT_APPLY(SET_HAS, value, [undefined]);
    return true;
  } catch {
    /* not Set */
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakMap */
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    /* not WeakSet */
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    /* not Promise */
  }
  if (REGEXP_SOURCE) {
    try {
      REFLECT_APPLY(REGEXP_SOURCE, value, []);
      return true;
    } catch {
      /* not RegExp */
    }
  }
  if (ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not ArrayBuffer */
    }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH) {
    try {
      REFLECT_APPLY(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value, []);
      return true;
    } catch {
      /* not SharedArrayBuffer */
    }
  }
  if (TYPED_ARRAY_TO_STRING_TAG) {
    try {
      if (REFLECT_APPLY(TYPED_ARRAY_TO_STRING_TAG, value, []) !== undefined)
        return true;
    } catch {
      /* not TypedArray */
    }
  }
  if (DATA_VIEW_BUFFER) {
    try {
      REFLECT_APPLY(DATA_VIEW_BUFFER, value, []);
      return true;
    } catch {
      /* not DataView */
    }
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  for (const fn of [
    STRING_VALUE_OF,
    NUMBER_VALUE_OF,
    BOOLEAN_VALUE_OF,
    SYMBOL_VALUE_OF,
    ...(BIGINT_VALUE_OF ? [BIGINT_VALUE_OF] : []),
  ]) {
    try {
      REFLECT_APPLY(fn, value, []);
      return true;
    } catch {
      /* not boxed primitive */
    }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (hasBuiltinBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function ownField(value: Record<string, unknown>, key: string): unknown {
  return REFLECT_APPLY(HAS_OWN, value, [key]) ? value[key] : undefined;
}

function requireNonNegativeFinite(
  name: string,
  value: unknown,
  fallback: number
): number {
  if (value === undefined) return fallback;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    Object.is(value, -0)
  ) {
    throw new RangeError(
      `BM25L option ${name} must be a non-negative finite number.`
    );
  }
  return value;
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
  if (!isPlainRecord(opts)) {
    throw new TypeError('BM25L options must be a plain object.');
  }
  const k1 = requireNonNegativeFinite('k1', ownField(opts, 'k1'), 1.5);
  const rawB = ownField(opts, 'b');
  const b = requireNonNegativeFinite('b', rawB, 0.75);
  if (b > 1) {
    throw new RangeError('BM25L option b must be between 0 and 1.');
  }
  const headingBoost = requireNonNegativeFinite(
    'headingBoost',
    ownField(opts, 'headingBoost'),
    0.3
  );
  const phraseBoost = requireNonNegativeFinite(
    'phraseBoost',
    ownField(opts, 'phraseBoost'),
    0.6
  );
  const rawProximityBonus = ownField(opts, 'proximityBonus');
  if (
    rawProximityBonus !== undefined &&
    typeof rawProximityBonus !== 'function'
  ) {
    throw new TypeError('BM25L option proximityBonus must be a function.');
  }
  const proximityBonus = rawProximityBonus as RankOptions['proximityBonus'];
  const safeAvgLen =
    typeof avgLen === 'number' && Number.isFinite(avgLen) && avgLen > 0
      ? avgLen
      : 1;
  const safeDocCount =
    typeof docCount === 'number' && Number.isFinite(docCount) && docCount > 0
      ? docCount
      : 0;

  let hasBlockTokenLens = false;
  if (blockTokenLens !== undefined) {
    try {
      hasBlockTokenLens = ARRAY_IS_ARRAY(blockTokenLens);
    } catch {
      hasBlockTokenLens = false;
    }
  }

  const results: Array<{ blockId: number; score: number }> = [];
  for (const [bid, data] of candidates) {
    let rawLen: unknown = undefined;
    if (
      hasBlockTokenLens &&
      blockTokenLens &&
      Number.isSafeInteger(bid) &&
      bid >= 0 &&
      REFLECT_APPLY(HAS_OWN, blockTokenLens, [bid])
    ) {
      rawLen = blockTokenLens[bid];
    }
    let len: number;
    if (
      typeof rawLen === 'number' &&
      Number.isFinite(rawLen) &&
      rawLen > 0 &&
      !Object.is(rawLen, -0)
    ) {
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
        Math.max(
          0,
          typeof rawDf === 'number' && Number.isFinite(rawDf) ? rawDf : 0
        ),
        safeDocCount
      );
      const idf = Math.log(1 + (safeDocCount - df + 0.5) / (df + 0.5));
      const normFactor = k1 * (1 - b + b * (len / safeAvgLen));
      const numer = tf * (k1 + 1);
      const denom = tf + normFactor;
      if (Number.isFinite(numer) && Number.isFinite(denom) && denom > 0) {
        score += idf * (numer / denom);
      } else if (Number.isFinite(normFactor)) {
        const scaledDenom = 1 + normFactor / tf;
        if (Number.isFinite(scaledDenom) && scaledDenom > 0) {
          score += idf * ((k1 + 1) / scaledDenom);
        }
      }
    }
    if (proximityBonus) {
      const bonus = proximityBonus(data);
      if (typeof bonus === 'number' && Number.isFinite(bonus) && bonus >= 0) {
        score *= bonus;
      }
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

    results.push({ blockId: bid, score });
  }
  results.sort((a, b2) => b2.score - a.score || a.blockId - b2.blockId);
  return results;
}
