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
    { enabled: true, wLex: -0, wSem: 1 },
    { enabled: true, wLex: 1, wSem: -0 },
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

test('rerankCandidates handles extreme finite lexical scores [-1e308, 1e308] without NaN', () => {
  const res = rerankCandidates(
    makeValidParams({
      lexical: [
        { blockId: 1, score: -1e308 },
        { blockId: 2, score: 0 },
        { blockId: 3, score: 1e308 },
      ],
      topN: 3,
      blend: { enabled: true, wLex: 1, wSem: 0 },
    })
  );
  for (const item of res.reranked) {
    assert.equal(Number.isFinite(item.score), true);
    assert.ok(item.score >= 0 && item.score <= 1);
  }
  const byId = new Map(res.reranked.map((r) => [r.blockId, r.score]));
  assert.equal(byId.get(1), 0);
  assert.equal(byId.get(2), 0.5);
  assert.equal(byId.get(3), 1);
});

test('rerankCandidates rejects revoked Proxy inputs, detached Float32Array, and keeps first duplicate sidecar blockId', () => {
  const revokedParams = Proxy.revocable(makeValidParams(), {});
  revokedParams.revoke();
  assert.throws(() => rerankCandidates(revokedParams.proxy), TypeError);

  const revokedLex = Proxy.revocable([], {});
  revokedLex.revoke();
  assert.throws(
    () => rerankCandidates(makeValidParams({ lexical: revokedLex.proxy })),
    TypeError
  );

  const buf = new ArrayBuffer(8);
  const detached = new Float32Array(buf);
  detached[0] = 1;
  detached[1] = 0;
  structuredClone(buf, { transfer: [buf] });
  assert.throws(
    () => rerankCandidates(makeValidParams({ queryEmbedding: detached })),
    TypeError
  );

  // Duplicate blockId in sidecar keeps first vector
  const sidecar = makeValidParams().sidecar;
  sidecar.blocks = [
    { blockId: 1, vector: [1, 0] },
    { blockId: 1, vector: [0, 1] },
    { blockId: 2, vector: [0, 1] },
  ];
  const dupRes = rerankCandidates(
    makeValidParams({
      lexical: [
        { blockId: 1, score: 10 },
        { blockId: 2, score: 10 },
      ],
      sidecar,
      queryEmbedding: new Float32Array([1, 0]),
      topN: 2,
      blend: { enabled: false, wLex: 0, wSem: 1 },
    })
  );
  assert.equal(dupRes.reranked[0].blockId, 1);
  assert.equal(dupRes.semanticScores.get(1), 1);
  assert.equal(dupRes.semanticScores.get(2), 0);
});
