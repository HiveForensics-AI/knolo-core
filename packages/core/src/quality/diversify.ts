// src/quality/diversify.ts
import { jaccard5 } from './similarity.js';

export type HitLike = { blockId: number; score: number; text: string; source?: string };

export type DiversifyOptions = {
  k: number;
  lambda?: number;      // trade-off relevance vs novelty
  simThreshold?: number; // near-duplicate cutoff
  sim?: (a: HitLike, b: HitLike) => number;
};

function safeIsArray(value: unknown): boolean {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isPlainCandidateObject(value: unknown): value is object {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    Object.prototype.hasOwnProperty.call(value, 'score');
    return true;
  } catch {
    return false;
  }
}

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
  if (!isPlainCandidateObject(opts)) return [];
  const k = ownField(opts, 'k');
  const rawLambda = ownField(opts, 'lambda');
  const rawThreshold = ownField(opts, 'simThreshold');
  const rawSim = ownField(opts, 'sim');
  const useDefaultSim = typeof rawSim !== 'function';
  const sim: (a: HitLike, b: HitLike) => number = useDefaultSim
    ? (a, b) => jaccard5(a.text, b.text)
    : (rawSim as (a: HitLike, b: HitLike) => number);
  const limit =
    typeof k === 'number' && Number.isFinite(k) && !Object.is(k, -0)
      ? Math.max(0, Math.floor(k))
      : 0;
  if (limit === 0 || !safeIsArray(hits) || hits.length === 0) return [];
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
  const pool: HitLike[] = [];
  const hitsLen = hits.length;
  for (let i = 0; i < hitsLen; i += 1) {
    if (!hasOwn(hits, i)) continue;
    const h = hits[i];
    if (!isPlainCandidateObject(h)) continue;
    const score = ownField(h, 'score');
    const blockId = ownField(h, 'blockId');
    const text = useDefaultSim ? ownField(h, 'text') : undefined;
    if (
      typeof score !== 'number' ||
      !Number.isFinite(score) ||
      typeof blockId !== 'number' ||
      !Number.isFinite(blockId) ||
      (useDefaultSim && typeof text !== 'string')
    ) {
      continue;
    }
    pool.push(h);
  }
  pool.sort((a, b) => b.score - a.score || a.blockId - b.blockId);
  const kept: HitLike[] = [];

  while (pool.length && kept.length < limit) {
    // compute MMR for current pool against kept
    let bestIdx = -1;
    let bestMMR = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const h = pool[i];
      let maxSim = 0;
      let duplicate = false;
      for (const s of kept) {
        const v = sim(h, s);
        if (!Number.isFinite(v)) continue;
        if (v > maxSim) maxSim = v;
        if (v >= threshold) {
          duplicate = true;
          break;
        }
      }
      // skip near-duplicates
      if (duplicate) continue;
      const mmr = safeLambda * h.score - (1 - safeLambda) * maxSim;
      if (bestIdx === -1 || mmr > bestMMR) {
        bestMMR = mmr;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    kept.push(pool.splice(bestIdx, 1)[0]);
  }

  return kept;
}
