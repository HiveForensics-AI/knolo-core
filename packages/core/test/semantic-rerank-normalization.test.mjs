import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  query,
  rerankCandidates,
} from '../dist/index.js';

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

test('query keeps hits past semantic.topN after the reranked hits', async () => {
  const words = ['river', 'castle', 'violin', 'harbor'];
  const docs = [
    ...words.map((word, i) => ({
      id: word,
      text: `${'alpha '.repeat(4 - i)}${word} story`,
    })),
    ...['desert', 'forest', 'glacier', 'canyon'].map((word) => ({
      id: word,
      text: `${word} unrelated words`,
    })),
  ];
  const vectorFor = (id) => (id === 'castle' ? [1, 0] : [0, 1]);
  const embeddings = docs.map((doc) => new Float32Array(vectorFor(doc.id)));
  const options = { topK: 4, queryExpansion: { enabled: false } };
  const semantic = {
    enabled: true,
    force: true,
    topN: 2,
    blend: { enabled: false },
    queryEmbedding: new Float32Array([1, 0]),
  };
  const lexicalPack = await mountPack({ src: await buildPack(docs) });
  const lexical = query(lexicalPack, 'alpha', options);
  assert.deepEqual(
    lexical.map((hit) => hit.source),
    ['river', 'castle', 'violin', 'harbor']
  );
  // The rerank covers only the first two hits and scores them in [0, 1].
  // The other two keep lexical scores above 1 but must stay behind them.
  assert.ok(lexical[3].score > 1);
  const sidecar = {
    version: 1,
    modelId: 'test',
    dimension: 2,
    metric: 'cosine',
    blocks: lexical.map((hit) => ({
      blockId: hit.blockId,
      vector: vectorFor(hit.source),
    })),
  };
  const withSidecar = query(lexicalPack, 'alpha', {
    ...options,
    semantic: { ...semantic, sidecar },
  });
  const embeddedPack = await mountPack({
    src: await buildPack(docs, {
      semantic: {
        enabled: true,
        modelId: 'test',
        embeddings,
        quantization: { type: 'int8_l2norm', perVectorScale: true },
      },
    }),
  });
  const embedded = query(embeddedPack, 'alpha', { ...options, semantic });
  for (const hits of [withSidecar, embedded]) {
    assert.deepEqual(
      hits.map((hit) => hit.source),
      ['castle', 'river', 'violin', 'harbor']
    );
    assert.deepEqual(
      hits.map((hit) => hit.evidence.blendedScore !== undefined),
      [true, true, false, false]
    );
    // The scores follow the order, and the lexical score stays in the evidence.
    for (let i = 1; i < hits.length; i++) {
      assert.ok(hits[i - 1].score > hits[i].score);
    }
    assert.equal(hits[2].evidence.lexicalScore, lexical[2].score);
  }
});

test('query keeps the best hit when topK is above 10 with the default topN', async () => {
  const topics = ['refund', 'invoice', 'password', 'shipping', 'holiday'];
  const docs = Array.from({ length: 80 }, (_, i) => ({
    id: `note-${i}`,
    text: `Note ${i}: the ${topics[i % 5]} rule for team ${i % 5} in region ${i % 4}.`,
  }));
  const pack = await mountPack({ src: await buildPack(docs) });
  const question = 'refund rule for team 2 in region 1';
  const options = { topK: 12, queryExpansion: { enabled: false } };
  const lexical = query(pack, question, { ...options, topK: 60 });
  // The final step gets topK * 5 = 60 hits. The rerank looks at the first 50.
  // The other hits have lexical scores above every blended score.
  assert.ok(lexical[55].score > 1);

  // The best lexical hit is also the closest vector.
  const [best] = lexical;
  const sidecar = {
    version: 1,
    modelId: 'test',
    dimension: 2,
    metric: 'cosine',
    blocks: docs.map((_, blockId) => ({
      blockId,
      vector: blockId === best.blockId ? [1, 0] : [1, blockId + 1],
    })),
  };
  const hits = query(pack, question, {
    ...options,
    semantic: {
      enabled: true,
      force: true,
      queryEmbedding: new Float32Array([1, 0]),
      sidecar,
    },
  });
  assert.equal(hits.length, 12);
  assert.equal(hits[0].source, best.source);
  assert.ok(hits.every((hit) => hit.evidence.blendedScore !== undefined));
});
