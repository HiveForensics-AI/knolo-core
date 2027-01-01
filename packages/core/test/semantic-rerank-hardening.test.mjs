import assert from 'node:assert/strict';
import test from 'node:test';
import { rerankCandidates } from '../dist/semantic/rerank.js';

function makeValidParams(overrides = {}) {
  return {
    lexical: [
      { blockId: 1, score: 10 },
      { blockId: 2, score: 5 },
    ],
    sidecar: {
      blocks: [
        { blockId: 1, vector: [1, 0] },
        { blockId: 2, vector: [0, 1] },
      ],
    },
    queryEmbedding: new Float32Array([0, 1]),
    topN: 2,
    blend: { enabled: true, wLex: 0.3, wSem: 0.7 },
    ...overrides,
  };
}

test('rerankCandidates rejects exotic built-ins, sparse arrays, and handles -0 topN cleanly', () => {
  const ok = rerankCandidates(makeValidParams());
  assert.equal(ok.reranked.length, 2);

  const exoticParams = Object.setPrototypeOf(new Date(), Object.prototype);
  Object.assign(exoticParams, makeValidParams());
  assert.throws(() => rerankCandidates(exoticParams), TypeError);

  const exoticBlend = Object.setPrototypeOf(new Map(), Object.prototype);
  Object.assign(exoticBlend, { enabled: true, wLex: 0.5, wSem: 0.5 });
  assert.throws(() => rerankCandidates(makeValidParams({ blend: exoticBlend })), TypeError);

  const exoticSidecar = Object.setPrototypeOf(new Set(), Object.prototype);
  exoticSidecar.blocks = [{ blockId: 1, vector: [1, 0] }];
  assert.throws(() => rerankCandidates(makeValidParams({ sidecar: exoticSidecar })), TypeError);

  const sparseLex = new Array(2);
  sparseLex[0] = { blockId: 1, score: 10 };
  assert.throws(() => rerankCandidates(makeValidParams({ lexical: sparseLex })), TypeError);

  const sparseBlocks = new Array(2);
  sparseBlocks[0] = { blockId: 1, vector: [1, 0] };
  assert.throws(() => rerankCandidates(makeValidParams({ sidecar: { blocks: sparseBlocks } })), TypeError);

  const negZeroRes = rerankCandidates(makeValidParams({ topN: -0 }));
  assert.equal(negZeroRes.semanticScores.size, 0);
  assert.equal(negZeroRes.reranked.length, 2);
});
