// src/quality/diversify.ts
import { jaccard5 } from './similarity.js';

export type HitLike = { blockId: number; score: number; text: string; source?: string };

export type DiversifyOptions = {
  k: number;
  lambda?: number;      // trade-off relevance vs novelty
  simThreshold?: number; // near-duplicate cutoff
  sim?: (a: HitLike, b: HitLike) => number;
};

export function diversifyAndDedupe(
  hits: HitLike[],
  opts: DiversifyOptions
): HitLike[] {
  const { k, lambda = 0.8, simThreshold = 0.92, sim = (a, b) => jaccard5(a.text, b.text) } = opts;
  const limit = Number.isFinite(k) ? Math.max(0, Math.floor(k)) : 0;
  if (limit === 0 || !Array.isArray(hits) || hits.length === 0) return [];
  const safeLambda = Number.isFinite(lambda) ? Math.min(1, Math.max(0, lambda)) : 0.8;
  const threshold = Number.isFinite(simThreshold) ? simThreshold : 0.92;
  const pool = hits
    .filter((h) => Boolean(h) && Number.isFinite(h.score))
    .sort((a, b) => b.score - a.score || a.blockId - b.blockId);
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
