import assert from 'node:assert/strict';
import test from 'node:test';
import { rerankCandidates } from '../dist/index.js';

function makeValidParams(overrides = {}) {
  return {
    lexical: [
      { blockId: 1, score: 10 },
      { blockId: 2, score: 5 },
      { blockId: 3, score: 1 },
    ],
    sidecar: {
      version: 1,
      packFingerprint: 'fnv1a-00000001',
      modelId: 'test-model',
      dimension: 2,
      metric: 'cosine',
      createdAt: '2026-01-01T00:00:00.000Z',
      blocks: [
        { blockId: 1, vector: [1, 0] },
        { blockId: 2, vector: [0, 1] },
        { blockId: 3, vector: [0.5, 0.5] },
      ],
    },
    queryEmbedding: new Float32Array([0, 1]),
    topN: 2,
    blend: { enabled: true, wLex: 0.7, wSem: 0.3 },
    ...overrides,
  };
}

test('rerankCandidates rejects invalid topN (negative, NaN, Infinity, float, -0)', () => {
  for (const topN of [-1, -0, Number.NaN, Number.POSITIVE_INFINITY, 1.5, '2']) {
    assert.throws(
      () => rerankCandidates(makeValidParams({ topN })),
      (err) => err instanceof Error,
      `Expected topN=${String(topN)} to throw`
    );
  }
});

test('rerankCandidates rejects invalid blend weights and minSemanticScore', () => {
  for (const blend of [
    null,
    [],
    { enabled: 'yes', wLex: 0.7, wSem: 0.3 },
    { enabled: true, wLex: -1, wSem: 2 },
    { enabled: true, wLex: 1, wSem: -0.5 },
    { enabled: true, wLex: Number.NaN, wSem: 0.3 },
    { enabled: true, wLex: Number.POSITIVE_INFINITY, wSem: 1 },
    { enabled: true, wLex: 1e308, wSem: 1e308 },
  ]) {
    assert.throws(
      () => rerankCandidates(makeValidParams({ blend })),
      (err) => err instanceof Error
    );
  }
  for (const minSemanticScore of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    '0.5',
  ]) {
    assert.throws(
      () => rerankCandidates(makeValidParams({ minSemanticScore })),
      (err) => err instanceof Error
    );
  }
});

test('rerankCandidates rejects sparse arrays, non-finite scores/vectors, and invalid blockIds', () => {
  const sparseLex = [{ blockId: 1, score: 10 }];
  sparseLex.length = 2;
  assert.throws(() =>
    rerankCandidates(makeValidParams({ lexical: sparseLex }))
  );

  assert.throws(() =>
    rerankCandidates(makeValidParams({ lexical: [{ blockId: -1, score: 1 }] }))
  );
  assert.throws(() =>
    rerankCandidates(
      makeValidParams({ queryEmbedding: new Float32Array([Number.NaN, 1]) })
    )
  );

  const badSidecar = makeValidParams().sidecar;
  badSidecar.blocks = [{ blockId: 1, vector: [1, Number.POSITIVE_INFINITY] }];
  assert.throws(() =>
    rerankCandidates(makeValidParams({ sidecar: badSidecar }))
  );
});

test('rerankCandidates rejects hostile getters, inherited properties, and Proxy length traps', () => {
  const paramsWithGetter = makeValidParams();
  let reads = 0;
  Object.defineProperty(paramsWithGetter.blend, 'wLex', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 0.5 : -10;
    },
  });
  assert.throws(() => rerankCandidates(paramsWithGetter));

  const inheritedBlend = Object.create({ enabled: true, wLex: 0.7, wSem: 0.3 });
  assert.throws(() =>
    rerankCandidates(makeValidParams({ blend: inheritedBlend }))
  );

  const proxyLex = new Proxy([], {
    get(target, prop) {
      if (prop === 'length') throw new Error('boom-length');
      return Reflect.get(target, prop);
    },
  });
  assert.throws(() => rerankCandidates(makeValidParams({ lexical: proxyLex })));
});

test('rerankCandidates preserves valid reranking behavior and handles topN=0', () => {
  const res = rerankCandidates(makeValidParams());
  assert.equal(res.reranked.length, 3);
  assert.equal(res.semanticScores.size, 2);
  assert.equal(res.blendedScores.size, 2);

  const zero = rerankCandidates(makeValidParams({ topN: 0 }));
  assert.deepEqual(zero.reranked, makeValidParams().lexical);
  assert.equal(zero.semanticScores.size, 0);
});
