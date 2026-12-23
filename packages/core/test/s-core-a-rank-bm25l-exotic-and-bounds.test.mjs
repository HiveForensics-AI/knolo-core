import assert from 'node:assert/strict';
import test from 'node:test';
import { rankBM25L } from '../dist/rank.js';

function makeFixture() {
  const candidates = new Map([
    [0, { tf: new Map([[1, 2]]), headingScore: 0.5 }],
    [1, { tf: new Map([[1, 1]]) }],
  ]);
  const dfs = new Map([[1, 1]]);
  return { candidates, dfs };
}

test('rankBM25L rejects prototype-stripped Errors, exotic options, -0/out-of-range parameters, and single-reads proximityBonus', () => {
  const { candidates, dfs } = makeFixture();

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const tagSpoofedError = Object.defineProperty(
    Object.setPrototypeOf(new Error('x'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return arguments;
  })();
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  for (const badOpts of [
    null,
    [],
    new Date(),
    strippedError,
    tagSpoofedError,
    argsObj,
    revoked.proxy,
    Object.create({ k1: 2 }),
  ]) {
    assert.throws(() => rankBM25L(candidates, 10, 5, dfs, [10, 10], badOpts), TypeError);
  }

  for (const bad of [
    { k1: -0 },
    { k1: -1 },
    { k1: Number.NaN },
    { b: -0 },
    { b: 1.5 },
    { headingBoost: -0 },
    { headingBoost: -0.1 },
    { phraseBoost: -0 },
    { phraseBoost: -0.5 },
  ]) {
    assert.throws(() => rankBM25L(candidates, 10, 5, dfs, [10, 10], bad), RangeError);
  }

  assert.throws(
    () => rankBM25L(candidates, 10, 5, dfs, [10, 10], { proximityBonus: 'bad' }),
    TypeError
  );

  // proximityBonus getter must be evaluated only once across all candidates.
  let bonusReads = 0;
  const opts = {};
  Object.defineProperty(opts, 'proximityBonus', {
    enumerable: true,
    get() {
      bonusReads += 1;
      return () => 1.1;
    },
  });
  const ranked = rankBM25L(candidates, 10, 5, dfs, [10, 10], opts);
  assert.equal(bonusReads, 1);
  assert.equal(ranked.length, 2);
});

test('rankBM25L avoids tf overflow, ignores sparse local-prototype lens, and guards negative boosts', () => {
  const hugeTf = new Map([[0, { tf: new Map([[1, 1e308]]) }]]);
  const dfs = new Map([[1, 1]]);
  const res = rankBM25L(hugeTf, 10, 5, dfs, [10]);
  assert.equal(Number.isFinite(res[0].score), true);
  assert.ok(res[0].score > 0);

  // Sparse blockTokenLens with local prototype hole leak must not inherit prototype length.
  const localProto = Object.create(Array.prototype);
  localProto[0] = 999999;
  const sparseLens = Object.setPrototypeOf([, 10], localProto);
  const { candidates } = makeFixture();
  const resSparse = rankBM25L(candidates, 10, 5, dfs, sparseLens);
  const resNoLens = rankBM25L(candidates, 10, 5, dfs, [undefined, 10]);
  assert.equal(resSparse[0].score, resNoLens[0].score);

  // Negative headingScore/fieldScore must not flip score negative.
  const negBoost = new Map([
    [0, { tf: new Map([[1, 2]]), headingScore: -10, fieldScore: -10 }],
  ]);
  const resNeg = rankBM25L(negBoost, 10, 5, dfs, [10]);
  assert.ok(resNeg[0].score > 0);
});
