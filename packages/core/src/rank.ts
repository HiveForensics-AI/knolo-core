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

export function rankBM25L(
  candidates: Map<number, { tf: Map<number, number>; pos?: Map<number, number[]>; hasPhrase?: boolean; headingScore?: number; fieldScore?: number }>,
  avgLen: number,
  docCount: number,
  dfs: Map<number, number>,
  blockTokenLens?: number[],
  opts: RankOptions = {}
): Array<{ blockId: number; score: number }> {
  const k1 = opts.k1 ?? 1.5;
  const b = opts.b ?? 0.75;
  const headingBoost = opts.headingBoost ?? 0.3;
  const phraseBoost = opts.phraseBoost ?? 0.6;
  const safeAvgLen = Number.isFinite(avgLen) && avgLen > 0 ? avgLen : 1;
  const safeDocCount = Number.isFinite(docCount) && docCount > 0 ? docCount : 0;

  const results: Array<{ blockId: number; score: number }> = [];
  for (const [bid, data] of candidates) {
    let len = blockTokenLens?.[bid];
    if (len === undefined) {
      let sum = 0;
      for (const tf of data.tf.values()) sum += tf;
      len = sum || 1;
    }
    let score = 0;
    for (const [tid, tf] of data.tf) {
      if (!Number.isFinite(tf) || tf <= 0) continue;
      const rawDf = dfs.get(tid) ?? 0;
      const df = Math.min(Math.max(0, Number.isFinite(rawDf) ? rawDf : 0), safeDocCount);
      const idf = Math.log(1 + (safeDocCount - df + 0.5) / (df + 0.5));
      const numer = tf * (k1 + 1);
      const denom = tf + k1 * (1 - b + b * (len / safeAvgLen));
      if (!Number.isFinite(denom) || denom <= 0) continue;
      score += idf * (numer / denom);
    }
    if (opts.proximityBonus) {
      const bonus = opts.proximityBonus(data);
      if (bonus !== undefined && Number.isFinite(bonus)) score *= bonus;
    }
    if (data.hasPhrase) score *= 1 + phraseBoost;
    if (data.headingScore && Number.isFinite(data.headingScore)) {
      score *= 1 + headingBoost * data.headingScore;
    }
    if (data.fieldScore && Number.isFinite(data.fieldScore)) {
      score *= 1 + 0.2 * Math.min(1, data.fieldScore);
      // A v4 field can contain terms that are intentionally absent from the
      // body lexicon. Keep those grounded matches above zero so they remain
      // meaningful candidates instead of becoming score-zero hits.
      score += 0.2 * Math.min(1, data.fieldScore);
    }

    results.push({ blockId: bid, score });
  }
  results.sort((a, b2) => b2.score - a.score || a.blockId - b2.blockId);
  return results;
}
