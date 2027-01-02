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

const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;

const NOOP = (): void => {};
const OBJECT_TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_HAS = Map.prototype.has;
const SET_HAS = Set.prototype.has;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const REGEXP_EXEC = RegExp.prototype.exec;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH_PROBE = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_PROBE = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const ERROR_IS_ERROR = (
  Error as unknown as { isError?: (value: unknown) => boolean }
).isError;

function hasExoticBrand(value: object): boolean {
  if (Object.prototype.hasOwnProperty.call(value, Symbol.toStringTag)) return true;
  if (typeof ERROR_IS_ERROR === 'function') {
    if (ERROR_IS_ERROR(value)) return true;
  } else {
    try {
      if (OBJECT_TO_STRING.call(value) === '[object Error]') return true;
    } catch {
      return true;
    }
  }
  try {
    if (OBJECT_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  if (TYPED_ARRAY_TAG_PROBE) {
    try {
      if (TYPED_ARRAY_TAG_PROBE.call(value) !== undefined) return true;
    } catch {
      // Non-TypedArray throws or returns undefined.
    }
  }
  try { DATE_VALUE_OF.call(value); return true; } catch { /* not Date */ }
  try { MAP_HAS.call(value, undefined); return true; } catch { /* not Map */ }
  try { SET_HAS.call(value, undefined); return true; } catch { /* not Set */ }
  try { WEAK_MAP_HAS.call(value, value); return true; } catch { /* not WeakMap */ }
  try { WEAK_SET_HAS.call(value, value); return true; } catch { /* not WeakSet */ }
  try { REGEXP_EXEC.call(value, ''); return true; } catch { /* not RegExp */ }
  try { PROMISE_THEN.call(value, NOOP, NOOP); return true; } catch { /* not Promise */ }
  if (ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not ArrayBuffer */ }
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE) {
    try { SHARED_ARRAY_BUFFER_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not SharedArrayBuffer */ }
  }
  if (DATA_VIEW_BYTE_LENGTH_PROBE) {
    try { DATA_VIEW_BYTE_LENGTH_PROBE.call(value); return true; } catch { /* not DataView */ }
  }
  try { BOOLEAN_VALUE_OF.call(value); return true; } catch { /* not Boolean */ }
  try { NUMBER_VALUE_OF.call(value); return true; } catch { /* not Number */ }
  try { STRING_VALUE_OF.call(value); return true; } catch { /* not String */ }
  try { SYMBOL_VALUE_OF.call(value); return true; } catch { /* not Symbol */ }
  if (BIGINT_VALUE_OF) {
    try { BIGINT_VALUE_OF.call(value); return true; } catch { /* not BigInt */ }
  }
  return false;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function ownOption(obj: Record<string, unknown> | undefined, key: string): unknown {
  return obj && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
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
  candidates: Map<number, { tf: Map<number, number>; pos?: Map<number, number[]>; hasPhrase?: boolean; headingScore?: number; fieldScore?: number }>,
  avgLen: number,
  docCount: number,
  dfs: Map<number, number>,
  blockTokenLens?: number[],
  opts: RankOptions = {}
): Array<{ blockId: number; score: number }> {
  const safeOpts = isPlainRecord(opts) ? opts : undefined;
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
    const rawLen = blockTokenLens?.[bid];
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
      const df = Math.min(Math.max(0, Number.isFinite(rawDf) ? rawDf : 0), safeDocCount);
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
      if (typeof bonus === 'number' && Number.isFinite(bonus) && bonus >= 0) score *= bonus;
    }
    if (data.hasPhrase) score *= 1 + phraseBoost;
    if (typeof data.headingScore === 'number' && Number.isFinite(data.headingScore) && data.headingScore > 0) {
      score *= 1 + headingBoost * data.headingScore;
    }
    if (typeof data.fieldScore === 'number' && Number.isFinite(data.fieldScore) && data.fieldScore > 0) {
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
