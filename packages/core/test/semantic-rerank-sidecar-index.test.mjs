import assert from 'node:assert/strict';
import test from 'node:test';
import { rerankCandidates } from '../dist/index.js';

test('rerankCandidates indexes sidecar blocks in one pass instead of scanning per candidate', () => {
  const blockCount = 200;
  const candidateCount = 50;
  const backing = Array.from({ length: blockCount }, (_, blockId) => ({
    blockId,
    vector: blockId % 2 === 0 ? [1, 0] : [0, 1],
  }));
  let findCalls = 0;
  let elementReads = 0;
  const tracked = new Proxy(backing, {
    get(target, prop, receiver) {
      if (prop === 'find') {
        findCalls += 1;
        return Reflect.get(target, prop, receiver);
      }
      if (typeof prop === 'string' && /^(?:0|[1-9]\d*)$/.test(prop)) {
        elementReads += 1;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const lexical = Array.from({ length: candidateCount }, (_, i) => ({
    blockId: blockCount - 1 - i,
    score: (candidateCount - i) / candidateCount,
  }));

  const result = rerankCandidates({
    lexical,
    sidecar: { version: 1, metric: 'cosine', blocks: tracked },
    queryEmbedding: new Float32Array([1, 0]),
    topN: candidateCount,
    blend: { enabled: true, wLex: 0.7, wSem: 0.3 },
  });

  assert.equal(result.reranked.length, candidateCount);
  assert.equal(findCalls, 0);
  assert.equal(elementReads, blockCount);
  // Even blockId aligns with [1, 0] (semNorm=1), odd aligns with [0, 1] (semNorm=0).
  assert.equal(result.semanticScores.get(198), 1);
  assert.equal(result.semanticScores.get(199), 0);
});

test('rerankCandidates keeps the first sidecar entry when blockId appears more than once', () => {
  const lexical = [
    { blockId: 10, score: 1 },
    { blockId: 20, score: 1 },
  ];
  const result = rerankCandidates({
    lexical,
    sidecar: {
      version: 1,
      metric: 'cosine',
      blocks: [
        { blockId: 10, vector: [1, 0] },
        { blockId: 10, vector: [0, 1] },
        { blockId: 20, vector: [0, 1] },
      ],
    },
    queryEmbedding: new Float32Array([1, 0]),
    topN: 2,
    blend: { enabled: false, wLex: 0, wSem: 1 },
  });

  assert.equal(result.semanticScores.get(10), 1);
  assert.equal(result.semanticScores.get(20), 0);
  assert.deepEqual(
    result.reranked.map((item) => item.blockId),
    [10, 20]
  );
});

test('rerankCandidates handles missing blocks, empty sidecar, and single-candidate pools', () => {
  const mixed = rerankCandidates({
    lexical: [
      { blockId: 1, score: 2 },
      { blockId: 2, score: 2 },
      { blockId: 3, score: 2 },
    ],
    sidecar: {
      version: 1,
      metric: 'cosine',
      blocks: [
        { blockId: 1, vector: [1, 0] },
        { blockId: 3, vector: [-1, 0] },
      ],
    },
    queryEmbedding: new Float32Array([1, 0]),
    topN: 3,
    blend: { enabled: false, wLex: 0, wSem: 1 },
  });
  // Raw cosine scores: block 1 -> 1, block 2 (missing) -> 0, block 3 -> -1.
  // Min-max normalized to [1, 0.5, 0].
  assert.equal(mixed.semanticScores.get(1), 1);
  assert.equal(mixed.semanticScores.get(2), 0.5);
  assert.equal(mixed.semanticScores.get(3), 0);
  assert.deepEqual(
    mixed.reranked.map((item) => item.blockId),
    [1, 2, 3]
  );

  const single = rerankCandidates({
    lexical: [{ blockId: 3, score: 1 }],
    sidecar: {
      version: 1,
      metric: 'cosine',
      blocks: [
        { blockId: 1, vector: [0, 1] },
        { blockId: 3, vector: [1, 0] },
      ],
    },
    queryEmbedding: new Float32Array([1, 0]),
    topN: 1,
    blend: { enabled: true, wLex: 0.5, wSem: 0.5 },
  });
  assert.deepEqual(single.reranked, [{ blockId: 3, score: 1 }]);
});
