import assert from 'node:assert/strict';
import test from 'node:test';
import { rerankCandidates } from '../dist/index.js';

const sidecar = { version: 1, metric: 'cosine', blocks: [] };
const query = new Float32Array([1, 0]);
const N = 200000;

function rerank(lexical, extra = {}) {
  return rerankCandidates({
    lexical,
    sidecar,
    queryEmbedding: query,
    topN: lexical.length,
    blend: { enabled: true, wLex: 1, wSem: 1 },
    ...extra,
  });
}

// With minSemanticScore above every semantic score, each head score is the
// normalized lexical score itself.
function lexicalOnly(lexical) {
  return rerank(lexical, { minSemanticScore: 2 });
}

// The min-max normalization of main, which spreads the list into Math.min/Math.max.
function referenceMinMax(values) {
  if (values.length === 0) return values;
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return values.map(() => 1);
  }
  return values.map((v) => Math.min(1, Math.max(0, (v - min) / (max - min))));
}

// Scores out of order: block i has score i / (N - 1), placed at a shuffled position.
function shuffledDistinct() {
  const ids = Array.from({ length: N }, (_, i) => i);
  let seed = 12345;
  for (let i = ids.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    const j = seed % (i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.map((id) => ({ blockId: id, score: id / (N - 1) }));
}

test('a long candidate list is reranked instead of overflowing the stack', () => {
  const distinct = shuffledDistinct();
  const lex = lexicalOnly(distinct);
  assert.equal(lex.reranked.length, N);
  assert.deepEqual(lex.reranked[0], { blockId: N - 1, score: 1 });
  assert.deepEqual(lex.reranked[N - 1], { blockId: 0, score: 0 });
  for (const id of [1, 1000, 99999, 100000, 150000, N - 2]) {
    assert.equal(lex.blendedScores.get(id), id / (N - 1), String(id));
    assert.equal(lex.reranked[N - 1 - id].blockId, id);
  }
  for (let i = 1; i < N; i++) {
    assert.ok(lex.reranked[i - 1].score >= lex.reranked[i].score);
  }

  // Blended: the semantic scores are all 1, so each score is (lexical + 1) / 2.
  const blended = rerank(distinct);
  assert.deepEqual(blended.reranked[0], { blockId: N - 1, score: 1 });
  assert.deepEqual(blended.reranked[N - 1], { blockId: 0, score: 0.5 });
  assert.equal(
    blended.blendedScores.get(100000),
    0.5 * (100000 / (N - 1)) + 0.5
  );

  // Blend off, as in the reproduction: the score is the semantic score.
  const off = rerank(distinct, { blend: { enabled: false, wLex: 1, wSem: 1 } });
  assert.equal(off.reranked.length, N);
  assert.ok(off.reranked.every((hit) => hit.score === 1));

  const equal = Array.from({ length: N }, (_, i) => ({ blockId: i, score: 1 }));
  const same = rerank(equal);
  assert.equal(same.reranked.length, N);
  assert.ok(same.reranked.every((hit) => hit.score === 1));
});

test('normalized scores match Math.min/Math.max on short lists, including values that are not numbers', () => {
  const pool = [
    0,
    -0,
    1,
    -1,
    0.5,
    -3,
    2,
    Infinity,
    -Infinity,
    NaN,
    undefined,
    null,
    '2',
    'x',
    '',
    true,
  ];
  let lists = 0;
  const check = (values) => {
    lists += 1;
    const lexical = values.map((score, blockId) => ({ blockId, score }));
    const result = lexicalOnly(lexical);
    const expected = referenceMinMax(values);
    assert.equal(result.blendedScores.size, values.length);
    assert.equal(result.reranked.length, values.length);
    for (let i = 0; i < values.length; i++) {
      const actual = result.blendedScores.get(i);
      assert.ok(
        Object.is(actual, expected[i]),
        JSON.stringify(values.map(String)) +
          ' at ' +
          i +
          ': ' +
          actual +
          ' vs ' +
          expected[i]
      );
    }
  };
  // Every list of one, two and three values from the pool, so NaN, undefined and
  // the strings appear first, in the middle and last.
  for (const a of pool) {
    check([a]);
    for (const b of pool) {
      check([a, b]);
      for (const c of pool) check([a, b, c]);
    }
  }
  assert.equal(lists, 16 + 16 ** 2 + 16 ** 3);
  check([]);
});

test('values whose conversion to a number has side effects are converted as before', () => {
  // Each object returns the next number of its own plan every time it is converted.
  const numbers = [0, -0, 1, -1, 0.5, 2, Infinity, -Infinity, NaN, 3];
  const makeList = (plans, log) =>
    plans.map((plan, id) => {
      let calls = 0;
      return {
        valueOf() {
          log.push(id);
          return plan[Math.min(calls++, plan.length - 1)];
        },
      };
    });
  let seed = 4242;
  const pick = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return numbers[seed % numbers.length];
  };
  let lists = 0;
  for (let round = 0; round < 300; round++) {
    const size = 1 + (round % 5);
    const plans = Array.from({ length: size }, () => [pick(), pick(), pick()]);
    const expectedLog = [];
    const expected = referenceMinMax(makeList(plans, expectedLog));
    const actualLog = [];
    const lexical = makeList(plans, actualLog).map((score, blockId) => ({
      blockId,
      score,
    }));
    const result = lexicalOnly(lexical);
    assert.deepEqual(
      actualLog,
      expectedLog,
      'conversion order, round ' + round
    );
    for (let i = 0; i < size; i++) {
      assert.ok(
        Object.is(result.blendedScores.get(i), expected[i]),
        'round ' + round + ' at ' + i
      );
    }
    lists += 1;
  }
  assert.equal(lists, 300);
  // Values that cannot be converted throw the same error as before.
  for (const bad of [Symbol('x'), 1n]) {
    assert.throws(() => referenceMinMax([1, bad]), TypeError);
    assert.throws(
      () =>
        lexicalOnly([
          { blockId: 0, score: 1 },
          { blockId: 1, score: bad },
        ]),
      TypeError
    );
  }
});

test('short lists keep their scores and order', () => {
  const lexical = [
    { blockId: 0, score: 0.2 },
    { blockId: 1, score: 0.9 },
    { blockId: 2, score: 0.5 },
    { blockId: 3, score: 0.5 },
  ];
  // Lexical 0.9, 0.5 and 0.2 normalize to 1, 3/7 and 0; the tail keeps 0.5.
  const result = rerank(lexical, { topN: 3 });
  assert.deepEqual(
    result.reranked.map((hit) => hit.blockId),
    [1, 2, 0, 3]
  );
  assert.deepEqual(
    result.reranked.map((hit) => hit.score),
    [1, 0.5 * (1 + 3 / 7), 0.5, 0.5]
  );
  // Equal scores normalize to 1.
  assert.deepEqual(
    rerank([
      { blockId: 5, score: 2 },
      { blockId: 6, score: 2 },
    ]).reranked,
    [
      { blockId: 5, score: 1 },
      { blockId: 6, score: 1 },
    ]
  );
  // A score that is not finite, first or last, makes every normalized score 1.
  for (const bad of [NaN, Infinity, -Infinity]) {
    for (const lexicalScores of [
      [bad, 1, -2],
      [1, -2, bad],
    ]) {
      const scored = lexicalOnly(
        lexicalScores.map((score, blockId) => ({ blockId, score }))
      );
      assert.deepEqual(
        scored.reranked.map((hit) => hit.score),
        [1, 1, 1],
        String(lexicalScores)
      );
    }
  }
  // Negative scores and signed zeros.
  assert.deepEqual(
    lexicalOnly([
      { blockId: 0, score: -4 },
      { blockId: 1, score: -0 },
      { blockId: 2, score: 4 },
    ]).reranked,
    [
      { blockId: 2, score: 1 },
      { blockId: 1, score: 0.5 },
      { blockId: 0, score: 0 },
    ]
  );
  // Sidecar vectors give different semantic scores.
  const vectors = {
    version: 1,
    metric: 'cosine',
    blocks: [
      { blockId: 0, vector: [1, 0] },
      { blockId: 1, vector: [0, 1] },
      { blockId: 2, vector: [0.7, 0.7] },
    ],
  };
  assert.deepEqual(
    rerank(lexical, { sidecar: vectors, topN: 3 }).reranked.map(
      (hit) => hit.blockId
    ),
    [2, 0, 1, 3]
  );
  assert.deepEqual(rerank([]).reranked, []);
});
