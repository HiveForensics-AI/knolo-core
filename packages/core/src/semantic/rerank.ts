import type { SemanticSidecar } from './types.js';
import { cosineSimilarity, normalizeVector } from './cosine.js';

export function rerankCandidates(params: {
  lexical: Array<{ blockId: number; score: number }>;
  sidecar: SemanticSidecar;
  queryEmbedding: Float32Array;
  topN: number;
  blend: { enabled: boolean; wLex: number; wSem: number };
  minSemanticScore?: number;
}): {
  reranked: Array<{ blockId: number; score: number }>;
  semanticScores: Map<number, number>;
  blendedScores: Map<number, number>;
} {
  const topN = Math.min(params.topN, params.lexical.length);
  const head = params.lexical.slice(0, topN);
  const tail = params.lexical.slice(topN);
  const q = normalizeVector(params.queryEmbedding);
  const semanticScores = new Map<number, number>();
  const blendedScores = new Map<number, number>();

  const lexNorm = minMax(head.map((h) => h.score));
  const semRaw: number[] = [];
  const sidecarBlocks = params.sidecar.blocks;
  // Index sidecar blocks once so reranking stays O(B + H) instead of O(B * H),
  // keeping the first matching entry to match Array.prototype.find semantics.
  let blocksById: Map<number, SemanticSidecar['blocks'][number]> | undefined;
  if (head.length > 1 && sidecarBlocks.length > 1) {
    blocksById = new Map();
    for (const block of sidecarBlocks) {
      if (!blocksById.has(block.blockId)) blocksById.set(block.blockId, block);
    }
  }
  let zeroVec: Float32Array | undefined;
  for (const item of head) {
    const rec = blocksById
      ? blocksById.get(item.blockId)
      : sidecarBlocks.find((b) => b.blockId === item.blockId);
    const vec = rec
      ? Float32Array.from(rec.vector)
      : (zeroVec ??= new Float32Array(q.length));
    semRaw.push(cosineSimilarity(q, vec));
  }
  const semNorm = minMax(semRaw);

  const denom = params.blend.wLex + params.blend.wSem;
  const wLex = denom > 0 ? params.blend.wLex / denom : 0.7;
  const wSem = denom > 0 ? params.blend.wSem / denom : 0.3;

  const reranked = head.map((item, idx) => {
    const sem = semNorm[idx];
    semanticScores.set(item.blockId, sem);
    if ((params.minSemanticScore ?? 0) > sem) {
      blendedScores.set(item.blockId, lexNorm[idx]);
      return { blockId: item.blockId, score: lexNorm[idx] };
    }
    const blended = params.blend.enabled ? wLex * lexNorm[idx] + wSem * sem : sem;
    blendedScores.set(item.blockId, blended);
    return { blockId: item.blockId, score: blended };
  });

  reranked.sort((a, b) => b.score - a.score || a.blockId - b.blockId);
  return { reranked: [...reranked, ...tail], semanticScores, blendedScores };
}

function minMax(values: number[]): number[] {
  if (values.length === 0) return values;
  const { min, max } = minMaxRange(values);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return values.map(() => 1);
  return values.map((v) => Math.min(1, Math.max(0, (v - min) / (max - min))));
}

// Math.min(...values) passes every value as an argument and overflows the
// call stack for long lists. The minimum and the maximum are folded in two
// passes, each converting every value to a number once with unary plus in list
// order, as Math.min(...values) and then Math.max(...values) convert their
// arguments, and each folding with Math.min or Math.max, so NaN, signed zeros
// and values that are not numbers give the same result as before, and a value
// whose conversion has side effects is converted the same number of times.
// This assumes that Math.min and Math.max are the native functions.
function minMaxRange(values: number[]): { min: number; max: number } {
  let min = Infinity;
  for (const value of values) min = Math.min(min, +value);
  let max = -Infinity;
  for (const value of values) max = Math.max(max, +value);
  return { min, max };
}
