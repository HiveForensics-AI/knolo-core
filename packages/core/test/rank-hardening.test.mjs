import assert from 'node:assert/strict';
import test from 'node:test';
import { rankBM25L } from '../dist/rank.js';

test('rankBM25L tolerates null/malformed opts, ignores inherited opts, and falls back on out-of-range parameters', () => {
  const candidates = new Map([[1, { tf: new Map([[10, 2]]) }]]);
  const dfs = new Map([[10, 1]]);
  const baseline = rankBM25L(candidates, 4, 2, dfs, [0, 4])[0].score;
  assert.ok(Number.isFinite(baseline) && baseline > 0);

  // null opts should not throw TypeError
  assert.equal(rankBM25L(candidates, 4, 2, dfs, [0, 4], null)[0].score, baseline);

  // inherited properties on opts should be ignored
  const inheritedOpts = Object.create({ k1: -5, b: 9, headingBoost: -1, phraseBoost: -1, proximityBonus: () => -99 });
  assert.equal(rankBM25L(candidates, 4, 2, dfs, [0, 4], inheritedOpts)[0].score, baseline);

  // NaN / negative / out-of-range parameters should fall back to defaults rather than producing NaN or negative scores
  const badParamScore = rankBM25L(candidates, 4, 2, dfs, [0, 4], {
    k1: Number.NaN,
    b: 2.5,
    headingBoost: -1,
    phraseBoost: Number.POSITIVE_INFINITY,
    proximityBonus: 'not-a-function',
  })[0].score;
  assert.equal(badParamScore, baseline);
});

test('rankBM25L ignores non-finite or negative tf entries when computing fallback document length', () => {
  const dfs = new Map([[10, 1]]);
  const clean = new Map([[1, { tf: new Map([[10, 2]]) }]]);
  const poisoned = new Map([
    [
      1,
      {
        tf: new Map([
          [10, 2],
          [11, Number.POSITIVE_INFINITY],
          [12, Number.NaN],
          [13, -100],
        ]),
      },
    ],
  ]);

  const cleanScore = rankBM25L(clean, 4, 2, dfs)[0].score;
  const poisonedScore = rankBM25L(poisoned, 4, 2, dfs)[0].score;
  assert.ok(Number.isFinite(poisonedScore) && poisonedScore > 0);
  assert.equal(poisonedScore, cleanScore);

  // Invalid blockTokenLens entries (negative or non-finite) should also fall back safely
  const badLenScore = rankBM25L(clean, 4, 2, dfs, [0, Number.NaN])[0].score;
  const negLenScore = rankBM25L(clean, 4, 2, dfs, [0, -10])[0].score;
  assert.equal(badLenScore, cleanScore);
  assert.equal(negLenScore, cleanScore);
});

test('rankBM25L avoids overflow to Infinity on huge finite tf values', () => {
  const candidates = new Map([[1, { tf: new Map([[10, 1e308]]) }]]);
  const dfs = new Map([[10, 1]]);
  const ranked = rankBM25L(candidates, 4, 2, dfs, [4]);
  assert.ok(Number.isFinite(ranked[0].score), `expected finite score, got ${ranked[0].score}`);
  assert.ok(ranked[0].score > 0);
});

test('rankBM25L clamps negative boosts and canonicalizes -0 scores', () => {
  const dfs = new Map([[10, 1]]);
  const candidates = new Map([
    [
      1,
      {
        tf: new Map([[10, 2]]),
        headingScore: -10,
        fieldScore: -5,
      },
    ],
  ]);
  const ranked = rankBM25L(candidates, 4, 2, dfs, [4], {
    proximityBonus: () => -2,
  });
  assert.ok(ranked[0].score > 0, `negative boosts should not invert score: ${ranked[0].score}`);

  const zeroBonus = rankBM25L(
    new Map([[1, { tf: new Map([[10, 2]]) }]]),
    4,
    2,
    dfs,
    [4],
    { proximityBonus: () => -0 }
  );
  assert.equal(zeroBonus[0].score, 0);
  assert.equal(Object.is(zeroBonus[0].score, -0), false);
});

test('rankBM25L rejects -0 options and document length while accepting +0', () => {
  const dfs = new Map([[10, 1]]);
  const candidates = new Map([
    [1, { tf: new Map([[10, 2]]), hasPhrase: true, headingScore: 1 }],
  ]);
  const fallbackLen = [0, 2]; // equals sum(tf) = 2; distinct from avgLen = 4 and len = 0
  const baseline = rankBM25L(candidates, 4, 2, dfs, fallbackLen)[0].score;

  // -0 options fall back to defaults
  assert.equal(
    rankBM25L(candidates, 4, 2, dfs, fallbackLen, { k1: -0 })[0].score,
    baseline
  );
  assert.equal(
    rankBM25L(candidates, 4, 2, dfs, fallbackLen, { b: -0 })[0].score,
    baseline
  );
  assert.equal(
    rankBM25L(candidates, 4, 2, dfs, fallbackLen, { headingBoost: -0 })[0]
      .score,
    baseline
  );
  assert.equal(
    rankBM25L(candidates, 4, 2, dfs, fallbackLen, { phraseBoost: -0 })[0].score,
    baseline
  );
  // -0 blockTokenLens entry falls back to sum(tf) = 2
  assert.equal(rankBM25L(candidates, 4, 2, dfs, [0, -0])[0].score, baseline);

  // +0 remains accepted for every domain that allows 0
  const zeroK1 = rankBM25L(candidates, 4, 2, dfs, fallbackLen, { k1: 0 })[0]
    .score;
  const zeroB = rankBM25L(candidates, 4, 2, dfs, fallbackLen, { b: 0 })[0]
    .score;
  const zeroHeading = rankBM25L(candidates, 4, 2, dfs, fallbackLen, {
    headingBoost: 0,
  })[0].score;
  const zeroPhrase = rankBM25L(candidates, 4, 2, dfs, fallbackLen, {
    phraseBoost: 0,
  })[0].score;
  const zeroLen = rankBM25L(candidates, 4, 2, dfs, [0, 0])[0].score;

  assert.notEqual(zeroK1, baseline);
  assert.notEqual(zeroB, baseline);
  assert.notEqual(zeroHeading, baseline);
  assert.notEqual(zeroPhrase, baseline);
  assert.notEqual(zeroLen, baseline);

  for (const score of [zeroK1, zeroB, zeroHeading, zeroPhrase, zeroLen]) {
    assert.ok(Number.isFinite(score) && score > 0);
  }
});

test('rankBM25L rejects prototype-stripped Errors as opts while accepting plain and null-prototype records', () => {
  const dfs = new Map([[10, 1]]);
  const candidates = new Map([[1, { tf: new Map([[10, 2]]) }]]);
  const baseline = rankBM25L(candidates, 4, 2, dfs, [0, 2])[0].score;
  const customK1 = rankBM25L(candidates, 4, 2, dfs, [0, 2], { k1: 0 })[0].score;
  assert.notEqual(customK1, baseline);

  // Plain and null-prototype records remain accepted as options
  const nullProtoOpts = Object.create(null);
  nullProtoOpts.k1 = 0;
  assert.equal(
    rankBM25L(candidates, 4, 2, dfs, [0, 2], nullProtoOpts)[0].score,
    customK1
  );

  // Prototype-stripped Error must be rejected as rank options
  const strippedError = new Error('boom');
  strippedError.k1 = 0;
  Object.setPrototypeOf(strippedError, null);
  assert.equal(
    rankBM25L(candidates, 4, 2, dfs, [0, 2], strippedError)[0].score,
    baseline
  );

  // Prototype-stripped Error with spoofed Symbol.toStringTag must also be rejected
  const spoofedError = new Error('boom');
  spoofedError.k1 = 0;
  Object.defineProperty(spoofedError, Symbol.toStringTag, { value: 'Object' });
  Object.setPrototypeOf(spoofedError, null);
  assert.equal(
    rankBM25L(candidates, 4, 2, dfs, [0, 2], spoofedError)[0].score,
    baseline
  );

  // Regular Error instance must also be rejected
  const normalError = new Error('boom');
  normalError.k1 = 0;
  assert.equal(
    rankBM25L(candidates, 4, 2, dfs, [0, 2], normalError)[0].score,
    baseline
  );

  // Stateful getters on an ordinary options record must be read at most once
  // (no structuredClone read during Error brand checking)
  const counts = {
    k1: 0,
    b: 0,
    headingBoost: 0,
    phraseBoost: 0,
    proximityBonus: 0,
  };
  const getterOpts = {
    get k1() {
      counts.k1 += 1;
      return counts.k1 === 1 ? 0 : 10;
    },
    get b() {
      counts.b += 1;
      return counts.b === 1 ? 0.5 : 0.9;
    },
    get headingBoost() {
      counts.headingBoost += 1;
      return counts.headingBoost === 1 ? 0.2 : 5;
    },
    get phraseBoost() {
      counts.phraseBoost += 1;
      return counts.phraseBoost === 1 ? 0.4 : 5;
    },
    get proximityBonus() {
      counts.proximityBonus += 1;
      return counts.proximityBonus === 1 ? () => 1 : () => 5;
    },
  };
  assert.equal(
    rankBM25L(candidates, 4, 2, dfs, [0, 2], getterOpts)[0].score,
    customK1
  );
  assert.deepEqual(counts, {
    k1: 1,
    b: 1,
    headingBoost: 1,
    phraseBoost: 1,
    proximityBonus: 1,
  });

  // Spoofed Error with own Symbol.toStringTag and a getter must be rejected without invoking the getter
  let spoofedGetterReads = 0;
  const spoofedWithGetter = new Error('boom');
  Object.defineProperty(spoofedWithGetter, Symbol.toStringTag, {
    value: 'Object',
  });
  Object.defineProperty(spoofedWithGetter, 'k1', {
    enumerable: true,
    get() {
      spoofedGetterReads += 1;
      return 0;
    },
  });
  Object.setPrototypeOf(spoofedWithGetter, null);
  assert.equal(
    rankBM25L(candidates, 4, 2, dfs, [0, 2], spoofedWithGetter)[0].score,
    baseline
  );
  assert.equal(spoofedGetterReads, 0);

  // Prototype-stripped Error with Object.prototype must also be rejected
  const objProtoError = new Error('boom');
  objProtoError.k1 = 0;
  Object.setPrototypeOf(objProtoError, Object.prototype);
  assert.equal(
    rankBM25L(candidates, 4, 2, dfs, [0, 2], objProtoError)[0].score,
    baseline
  );

  // Prototype-stripped Error with getter and no Symbol.toStringTag must be rejected without invoking getter
  let strippedGetterReads = 0;
  const strippedWithGetter = new Error('boom');
  Object.defineProperty(strippedWithGetter, 'k1', {
    enumerable: true,
    get() {
      strippedGetterReads += 1;
      return 0;
    },
  });
  Object.setPrototypeOf(strippedWithGetter, null);
  assert.equal(
    rankBM25L(candidates, 4, 2, dfs, [0, 2], strippedWithGetter)[0].score,
    baseline
  );
  assert.equal(strippedGetterReads, 0);
});
