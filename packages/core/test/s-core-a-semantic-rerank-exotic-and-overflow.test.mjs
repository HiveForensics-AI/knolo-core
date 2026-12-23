import assert from 'node:assert/strict';
import test from 'node:test';
import { rerankCandidates } from '../dist/semantic/rerank.js';

function baseParams() {
  return {
    lexical: [
      { blockId: 1, score: 10 },
      { blockId: 2, score: 5 },
    ],
    sidecar: {
      version: 1,
      packFingerprint: 'fnv1a-00000001',
      modelId: 'embed-v1',
      dimension: 2,
      metric: 'cosine',
      createdAt: '2026-01-01T00:00:00.000Z',
      blocks: [
        { blockId: 1, vector: [1, 0] },
        { blockId: 2, vector: [0, 1] },
      ],
    },
    queryEmbedding: new Float32Array([0, 1]),
    topN: 2,
    blend: { enabled: true, wLex: 0.5, wSem: 0.5 },
  };
}

test('rerankCandidates rejects exotic built-ins, revoked proxies, sparse arrays, and -0 topN', () => {
  const base = baseParams();
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), base);
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), base),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return Object.assign(arguments, base);
  })();
  const revoked = Proxy.revocable({ ...base }, {});
  revoked.revoke();

  for (const bad of [null, [], new Date(), strippedError, tagSpoofedError, argsObj, revoked.proxy]) {
    assert.throws(() => rerankCandidates(bad), /plain object/i);
  }
  assert.throws(
    () => rerankCandidates({ ...base, blend: Object.setPrototypeOf(new Error('x'), null) }),
    /plain object/i
  );
  assert.throws(
    () => rerankCandidates({ ...base, sidecar: Object.setPrototypeOf(new Error('x'), null) }),
    /plain object/i
  );
  assert.throws(() => rerankCandidates({ ...base, topN: -0 }), RangeError);

  const localProto = Object.create(Array.prototype);
  localProto[1] = { blockId: 2, score: 5 };
  const sparseLex = Object.setPrototypeOf([{ blockId: 1, score: 10 }, ,], localProto);
  assert.throws(() => rerankCandidates({ ...base, lexical: sparseLex }), /dense/i);
});

test('rerankCandidates avoids minMax span overflow, normalizes huge blend weights, rejects -0 blend weights, and L2-normalizes sidecar vectors', () => {
  // Extreme finite lexical scores (-1e308 vs +1e308) must not collapse to 0 from (max - min) === Infinity.
  const extreme = rerankCandidates({
    ...baseParams(),
    lexical: [
      { blockId: 1, score: 1e308 },
      { blockId: 2, score: -1e308 },
    ],
    blend: { enabled: true, wLex: 1, wSem: 0 },
  });
  assert.equal(extreme.blendedScores.get(1), 1);
  assert.equal(extreme.blendedScores.get(2), 0);

  // Huge blend weights (1e308, 1e308) scale cleanly without NaN overflow.
  const hugeWeights = rerankCandidates({
    ...baseParams(),
    blend: { enabled: true, wLex: 1e308, wSem: 1e308 },
  });
  assert.ok(Number.isFinite(hugeWeights.blendedScores.get(1)));
  assert.ok(Math.abs(hugeWeights.blendedScores.get(1) - 0.5) < 1e-6);

  // -0 blend weights fall back to default 0.7/0.3 instead of being accepted as valid weights.
  const negZeroWeights = rerankCandidates({
    ...baseParams(),
    blend: { enabled: true, wLex: -0, wSem: 1 },
  });
  assert.ok(Math.abs(negZeroWeights.blendedScores.get(1) - 0.7) < 1e-6);

  // Unnormalized sidecar vectors are L2-normalized before cosine similarity.
  const unnorm = rerankCandidates({
    ...baseParams(),
    sidecar: {
      ...baseParams().sidecar,
      blocks: [
        { blockId: 1, vector: [100, 0] },
        { blockId: 2, vector: [0, 1] },
      ],
    },
    blend: { enabled: false, wLex: 0.7, wSem: 0.3 },
  });
  assert.equal(unnorm.reranked[0].blockId, 2);
});
