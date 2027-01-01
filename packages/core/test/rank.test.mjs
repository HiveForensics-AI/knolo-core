import assert from 'node:assert/strict';
import test from 'node:test';
import { rankBM25L } from '../dist/rank.js';

test('rankBM25L produces finite scores when avgLen is zero or non-finite', () => {
  const candidates = new Map([
    [0, { tf: new Map([[1, 2]]) }],
    [1, { tf: new Map([[1, 1]]) }],
  ]);
  const dfs = new Map([[1, 2]]);
  for (const badAvgLen of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const ranked = rankBM25L(candidates, badAvgLen, 2, dfs, [0, 4]);
    assert.equal(ranked.length, 2);
    for (const item of ranked) {
      assert.equal(Number.isFinite(item.score), true, `avgLen=${badAvgLen}`);
      assert.ok(item.score > 0, `avgLen=${badAvgLen}`);
    }
  }
});

test('rankBM25L clamps out-of-range df and ignores zero/non-finite term frequencies', () => {
  const candidates = new Map([
    [
      0,
      {
        tf: new Map([
          [1, 2],
          [2, 0],
          [3, Number.NaN],
        ]),
      },
    ],
    [1, { tf: new Map([[1, 1]]) }],
  ]);
  // df > docCount previously made 1 + (docCount - df + 0.5) / (df + 0.5) <= 0 -> NaN/-Infinity.
  const dfs = new Map([
    [1, 10],
    [2, -3],
    [3, 1],
  ]);
  const ranked = rankBM25L(candidates, 5, 2, dfs, [4, 4]);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].blockId, 0);
  for (const item of ranked) {
    assert.equal(Number.isFinite(item.score), true);
    assert.ok(item.score > 0);
  }
});

test('rankBM25L ignores non-finite proximityBonus, headingScore, and fieldScore values', () => {
  const candidates = new Map([
    [
      0,
      {
        tf: new Map([[1, 2]]),
        headingScore: Number.NaN,
        fieldScore: Number.POSITIVE_INFINITY,
      },
    ],
  ]);
  const ranked = rankBM25L(candidates, 5, 2, new Map([[1, 1]]), [4], {
    proximityBonus: () => Number.NaN,
  });
  assert.equal(ranked.length, 1);
  assert.equal(Number.isFinite(ranked[0].score), true);
  assert.ok(ranked[0].score > 0);
});
