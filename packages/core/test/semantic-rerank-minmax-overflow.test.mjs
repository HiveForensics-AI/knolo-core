import assert from 'node:assert/strict';
import test from 'node:test';
import { rerankCandidates } from '../dist/index.js';

test('rerankCandidates normalizes wide-range finite lexical scores without Infinity/Infinity NaN overflow', () => {
  const sidecar = {
    version: 1,
    modelId: 'test',
    dims: 2,
    blocks: [
      { blockId: 1, vector: [1, 0] },
      { blockId: 2, vector: [1, 0] },
      { blockId: 3, vector: [1, 0] },
    ],
  };

  const symmetric = rerankCandidates({
    lexical: [
      { blockId: 1, score: -1e308 },
      { blockId: 2, score: 0 },
      { blockId: 3, score: 1e308 },
    ],
    sidecar,
    queryEmbedding: new Float32Array([1, 0]),
    topN: 3,
    blend: { enabled: true, wLex: 1, wSem: 0 },
  });
  assert.deepEqual(
    symmetric.reranked.map((item) => item.blockId),
    [3, 2, 1]
  );
  assert.equal(symmetric.blendedScores.get(1), 0);
  assert.equal(symmetric.blendedScores.get(2), 0.5);
  assert.equal(symmetric.blendedScores.get(3), 1);
  assert.equal(
    symmetric.reranked.every((item) => Number.isFinite(item.score)),
    true
  );

  const asymmetric = rerankCandidates({
    lexical: [
      { blockId: 1, score: -1e308 },
      { blockId: 2, score: 1e307 },
      { blockId: 3, score: 1e308 },
    ],
    sidecar,
    queryEmbedding: new Float32Array([1, 0]),
    topN: 3,
    blend: { enabled: true, wLex: 1, wSem: 0 },
  });
  assert.deepEqual(
    asymmetric.reranked.map((item) => item.blockId),
    [3, 2, 1]
  );
  assert.equal(asymmetric.blendedScores.get(1), 0);
  assert.ok(Math.abs(asymmetric.blendedScores.get(2) - 0.55) < 1e-12);
  assert.equal(asymmetric.blendedScores.get(3), 1);

  const maxBounds = rerankCandidates({
    lexical: [
      { blockId: 1, score: -Number.MAX_VALUE },
      { blockId: 2, score: Number.MAX_VALUE },
    ],
    sidecar,
    queryEmbedding: new Float32Array([1, 0]),
    topN: 2,
    blend: { enabled: true, wLex: 0.7, wSem: 0.3 },
  });
  assert.deepEqual(
    maxBounds.reranked.map((item) => item.blockId),
    [2, 1]
  );
  assert.equal(maxBounds.blendedScores.get(1), 0.3);
  assert.equal(maxBounds.blendedScores.get(2), 1);
});
