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
const OBJ_HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const REFLECT_APPLY = Reflect.apply;
const ERROR_IS_ERROR = (Error as { isError?: (value: unknown) => boolean }).isError;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    // Reject own Symbol.toStringTag before Object.prototype.toString so built-ins
    // such as Error (even prototype-stripped) cannot spoof '[object Object]' on
    // Node 20 and Node 22 where Error.isError is unavailable, without cloning
    // options records or triggering their enumerable getters.
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !ERROR_IS_ERROR?.(value) && !(value instanceof Error);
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

type ScoredBlock = { blockId: number; score: number };

function bestFirst(a: ScoredBlock, b: ScoredBlock): number {
  return b.score - a.score || a.blockId - b.blockId;
}

// Compact in weakest-first order. When later blocks keep improving on the
// earlier scores, a batch is already in that order and needs no sort.
function trimBatch(batch: ScoredBlock[], keep: number): ScoredBlock {
  let i = 1;
  while (i < batch.length && bestFirst(batch[i], batch[i - 1]) < 0) i++;
  if (i < batch.length) batch.sort((a, b) => bestFirst(b, a));
  batch.splice(0, keep);
  return batch[0];
}

export function rankBM25L(
  candidates: Map<number, { tf: Map<number, number>; pos?: Map<number, number[]>; hasPhrase?: boolean; headingScore?: number; fieldScore?: number }>,
  avgLen: number,
  docCount: number,
  dfs: Map<number, number>,
  blockTokenLens?: number[],
  opts: RankOptions = {},
  limit = Infinity
): ScoredBlock[] {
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

  const keep = Number.isSafeInteger(limit) && limit > 0 ? limit : Infinity;
  const results: ScoredBlock[] = [];
  let cutoff: ScoredBlock | undefined;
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
    const hit = { blockId: bid, score: finalScore };
    if (cutoff && bestFirst(hit, cutoff) >= 0) continue;
    results.push(hit);
    // The retained blocks outrank all discarded blocks. The cutoff can only
    // improve, and a late tie with a lower block ID can still enter the prefix.
    if (results.length === 2 * keep) cutoff = trimBatch(results, keep);
  }
  results.sort(bestFirst);
  if (results.length > keep) results.length = keep;
  return results;
}
