import assert from 'node:assert/strict';
import test from 'node:test';
import { rerankCandidates } from '../dist/index.js';

test('rerankCandidates clamps negative and NaN topN to 0 without slicing from end', () => {
  const lexical = [
    { blockId: 0, score: 10 },
    { blockId: 1, score: 5 },
    { blockId: 2, score: 1 },
  ];
  const sidecar = {
    version: 1,
    modelId: 'test',
    dims: 2,
    blocks: [
      { blockId: 0, vector: [1, 0] },
      { blockId: 1, vector: [0, 1] },
      { blockId: 2, vector: [1, 1] },
    ],
  };
  for (const topN of [-1, -5, Number.NaN, 0]) {
    const res = rerankCandidates({
      lexical,
      sidecar,
      queryEmbedding: new Float32Array([0, 1]),
      topN,
      blend: { enabled: true, wLex: 0.7, wSem: 0.3 },
    });
    assert.deepEqual(res.reranked, lexical);
    assert.equal(res.semanticScores.size, 0);
    assert.equal(res.blendedScores.size, 0);
  }
});

test('rerankCandidates normalizes sidecar block vectors before cosine similarity', () => {
  const lexical = [
    { blockId: 0, score: 1 },
    { blockId: 1, score: 1 },
  ];
  const sidecar = {
    version: 1,
    modelId: 'test',
    dims: 2,
    blocks: [
      { blockId: 0, vector: [1, 0] }, // 0 degrees: true cosine = 1.0
      { blockId: 1, vector: [2, 2] }, // 45 degrees: true cosine = 0.7071, raw dot = 2.0
    ],
  };
  const res = rerankCandidates({
    lexical,
    sidecar,
    queryEmbedding: new Float32Array([1, 0]),
    topN: 2,
    blend: { enabled: false, wLex: 0.7, wSem: 0.3 },
  });
  assert.deepEqual(
    res.reranked.map((item) => item.blockId),
    [0, 1]
  );
  assert.equal(res.semanticScores.get(0), 1);
  assert.equal(res.semanticScores.get(1), 0);
});

test('rerankCandidates handles non-finite, negative, and overflowing blend weights cleanly', () => {
  const lexical = [
    { blockId: 0, score: 0.2 },
    { blockId: 1, score: 0.9 },
  ];
  const sidecar = {
    version: 1,
    modelId: 'test',
    dims: 2,
    blocks: [
      { blockId: 0, vector: [1, 0] },
      { blockId: 1, vector: [0, 1] },
    ],
  };

  // Non-finite weights fall back to 0.7 / 0.3 without NaN.
  const infRes = rerankCandidates({
    lexical,
    sidecar,
    queryEmbedding: new Float32Array([1, 0]),
    topN: 2,
    blend: { enabled: true, wLex: Number.POSITIVE_INFINITY, wSem: 1 },
  });
  assert.equal(infRes.reranked.every((item) => Number.isFinite(item.score)), true);
  assert.equal(infRes.blendedScores.get(1), 0.7);
  assert.equal(infRes.blendedScores.get(0), 0.3);

  // Negative weights fall back to 0.7 / 0.3 instead of producing out-of-range or inverted scores.
  const negRes = rerankCandidates({
    lexical,
    sidecar,
    queryEmbedding: new Float32Array([1, 0]),
    topN: 2,
    blend: { enabled: true, wLex: -1, wSem: 2 },
  });
  assert.equal(negRes.blendedScores.get(1), 0.7);
  assert.equal(negRes.blendedScores.get(0), 0.3);

  // Large finite weights (1e308, 1e308) scale cleanly to 0.5 / 0.5 without collapsing to 0.
  const hugeRes = rerankCandidates({
    lexical,
    sidecar,
    queryEmbedding: new Float32Array([1, 0]),
    topN: 2,
    blend: { enabled: true, wLex: 1e308, wSem: 1e308 },
  });
  assert.equal(hugeRes.blendedScores.get(0), 0.5);
  assert.equal(hugeRes.blendedScores.get(1), 0.5);
});

test('rerankCandidates rejects -0 blend weights and accepts +0 blend weights', () => {
  const lexical = [
    { blockId: 0, score: 0.2 },
    { blockId: 1, score: 0.9 },
  ];
  const sidecar = {
    version: 1,
    modelId: 'test',
    dims: 2,
    blocks: [
      { blockId: 0, vector: [1, 0] },
      { blockId: 1, vector: [0, 1] },
    ],
  };

  // Any -0 weight falls back to default 0.7 / 0.3 weights and never produces -0 scores.
  for (const [wLex, wSem] of [
    [-0, 1],
    [1, -0],
    [-0, 0],
    [0, -0],
    [-0, -0],
  ]) {
    const res = rerankCandidates({
      lexical,
      sidecar,
      queryEmbedding: new Float32Array([1, 0]),
      topN: 2,
      blend: { enabled: true, wLex, wSem },
    });
    assert.equal(Object.is(res.blendedScores.get(1), 0.7), true);
    assert.equal(Object.is(res.blendedScores.get(0), 0.3), true);
    assert.equal(
      res.reranked.every((item) => !Object.is(item.score, -0)),
      true
    );
  }

  // Real +0 weight is accepted cleanly.
  const lexOnly = rerankCandidates({
    lexical,
    sidecar,
    queryEmbedding: new Float32Array([1, 0]),
    topN: 2,
    blend: { enabled: true, wLex: 1, wSem: 0 },
  });
  assert.equal(Object.is(lexOnly.blendedScores.get(1), 1), true);
  assert.equal(Object.is(lexOnly.blendedScores.get(0), 0), true);

  const semOnly = rerankCandidates({
    lexical,
    sidecar,
    queryEmbedding: new Float32Array([1, 0]),
    topN: 2,
    blend: { enabled: true, wLex: 0, wSem: 1 },
  });
  assert.equal(Object.is(semOnly.blendedScores.get(0), 1), true);
  assert.equal(Object.is(semOnly.blendedScores.get(1), 0), true);

  const bothZero = rerankCandidates({
    lexical,
    sidecar,
    queryEmbedding: new Float32Array([1, 0]),
    topN: 2,
    blend: { enabled: true, wLex: 0, wSem: 0 },
  });
  assert.equal(Object.is(bothZero.blendedScores.get(1), 0.7), true);
  assert.equal(Object.is(bothZero.blendedScores.get(0), 0.3), true);
});
