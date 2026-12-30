// src/quality/diversify.ts
import { forEachNgram } from './similarity.js';

export type HitLike = { blockId: number; score: number; text: string; source?: string };

export type DiversifyOptions = {
  k: number;
  lambda?: number;      // trade-off relevance vs novelty
  simThreshold?: number; // near-duplicate cutoff
  sim?: (a: HitLike, b: HitLike) => number;
};

function hasOwn(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: object, key: string | number): unknown {
  return hasOwn(value, key)
    ? (value as Record<string | number, unknown>)[key]
    : undefined;
}

export function diversifyAndDedupe(
  hits: HitLike[],
  opts: DiversifyOptions
): HitLike[] {
  if (!opts || typeof opts !== 'object' || Array.isArray(opts)) return [];
  const k = ownField(opts, 'k');
  const rawLambda = ownField(opts, 'lambda');
  const rawThreshold = ownField(opts, 'simThreshold');
  const rawSim = ownField(opts, 'sim');
  const sim: (a: HitLike, b: HitLike) => number =
    typeof rawSim === 'function'
      ? (rawSim as (a: HitLike, b: HitLike) => number)
      : textSimilarity();
  const limit =
    typeof k === 'number' && Number.isFinite(k) && !Object.is(k, -0)
      ? Math.max(0, Math.floor(k))
      : 0;
  if (limit === 0 || !Array.isArray(hits) || hits.length === 0) return [];
  const safeLambda =
    typeof rawLambda === 'number' &&
    Number.isFinite(rawLambda) &&
    !Object.is(rawLambda, -0)
      ? Math.min(1, Math.max(0, rawLambda))
      : 0.8;
  const threshold =
    typeof rawThreshold === 'number' &&
    Number.isFinite(rawThreshold) &&
    !Object.is(rawThreshold, -0)
      ? rawThreshold
      : 0.92;
  // maxSim covers the first `compared` kept hits, so each pair is compared once.
  const pool: Array<{ hit: HitLike; maxSim: number; compared: number }> = [];
  const hitsLen = hits.length;
  for (let i = 0; i < hitsLen; i += 1) {
    if (!hasOwn(hits, i)) continue;
    const h = hits[i];
    if (!h || typeof h !== 'object' || Array.isArray(h)) continue;
    const score = ownField(h, 'score');
    const blockId = ownField(h, 'blockId');
    if (
      typeof score !== 'number' ||
      !Number.isFinite(score) ||
      typeof blockId !== 'number' ||
      !Number.isFinite(blockId)
    ) {
      continue;
    }
    pool.push({ hit: h, maxSim: 0, compared: 0 });
  }
  pool.sort(
    (a, b) => b.hit.score - a.hit.score || a.hit.blockId - b.hit.blockId
  );
  const kept: HitLike[] = [];

  while (pool.length && kept.length < limit) {
    // compute MMR for current pool against kept
    let bestIdx = -1;
    let bestMMR = -Infinity;
    let i = 0;
    while (i < pool.length) {
      const candidate = pool[i];
      const h = candidate.hit;
      // Similarity only lowers MMR and the pool is in score order, so neither
      // this hit nor any later one can beat the best so far.
      if (bestIdx !== -1 && bestMMR >= safeLambda * h.score) break;
      let duplicate = false;
      while (!duplicate && candidate.compared < kept.length) {
        const v = sim(h, kept[candidate.compared]);
        candidate.compared += 1;
        if (!Number.isFinite(v)) continue;
        if (v > candidate.maxSim) candidate.maxSim = v;
        duplicate = v >= threshold;
      }
      // A near-duplicate of a kept hit stays one, so drop it.
      if (duplicate) {
        pool.splice(i, 1);
        continue;
      }
      const mmr =
        safeLambda * h.score - (1 - safeLambda) * candidate.maxSim;
      if (bestIdx === -1 || mmr > bestMMR) {
        bestMMR = mmr;
        bestIdx = i;
      }
      i += 1;
    }
    if (bestIdx === -1) break;
    kept.push(pool.splice(bestIdx, 1)[0].hit);
  }

  return kept;
}

// Assign exact 5-grams consecutive IDs for this selection only. Each text
// keeps one bit per distinct gram in the words it touches. Two texts share
// a gram exactly when the corresponding bit is set in both words.
function textSimilarity(): NonNullable<DiversifyOptions['sim']> {
  type Row = { size: number; words: Map<number, number> };
  const ids = new Map<string, number>();
  const rows = new Map<string, Row>();

  function row(text: string): Row {
    const previous = rows.get(text);
    if (previous) return previous;

    const words = new Map<number, number>();
    let size = 0;
    forEachNgram(text, 5, (gram) => {
      let id = ids.get(gram);
      if (id === undefined) {
        id = ids.size;
        ids.set(gram, id);
      }
      const address = Math.floor(id / 32);
      const bit = 1 << (id & 31);
      const word = words.get(address) ?? 0;
      if ((word & bit) === 0) {
        words.set(address, word | bit);
        size++;
      }
    });
    const result = { size, words };
    rows.set(text, result);
    return result;
  }

  return (a, b) => {
    const leftText = a.text;
    const rightText = b.text;
    const left = row(leftText);
    const right = row(rightText);
    let small = left.words;
    let large = right.words;
    if (small.size > large.size) {
      small = right.words;
      large = left.words;
    }
    let shared = 0;
    for (const [address, word] of small) {
      shared += popcount(word & (large.get(address) ?? 0));
    }
    const union = left.size + right.size - shared;
    return union ? shared / union : 1;
  };
}

// Count the intersections in pairs of bits, nibbles and then bytes.
// The high byte of the product holds the sum of the four byte counts.
function popcount(bits: number): number {
  bits -= (bits >>> 1) & 0x55555555;
  bits = (bits & 0x33333333) + ((bits >>> 2) & 0x33333333);
  return Math.imul((bits + (bits >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}
