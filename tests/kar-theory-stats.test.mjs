import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bootstrapMean,
  latencyQuantiles,
  mulberry32,
  percentile,
  round,
  summarize,
} from '../experiments/kar-theory/src/stats.mjs';

test('percentile rejects non-finite, -0, or out-of-range quantiles and invalid arrays', () => {
  for (const badP of [
    Number.NaN,
    -0,
    -0.1,
    1.1,
    Number.POSITIVE_INFINITY,
    '0.5',
  ]) {
    assert.throws(() => percentile([1, 2, 3], badP), RangeError);
  }
  assert.throws(() => percentile([1, Number.NaN, 3], 0.5), RangeError);

  const rev = Proxy.revocable([1, 2, 3], {});
  rev.revoke();
  assert.throws(() => percentile(rev.proxy, 0.5), TypeError);

  const sparse = [];
  sparse[10_000_000] = 1;
  const t0 = performance.now();
  assert.throws(() => percentile(sparse, 0.5), RangeError);
  assert.ok(performance.now() - t0 < 50);

  const hole = [1, , 3];
  assert.throws(() => percentile(hole, 0.5), TypeError);

  let lenCalls = 0;
  const mutLen = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenCalls += 1;
        return lenCalls === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => percentile(mutLen, 0.5), TypeError);

  assert.equal(percentile([10, 20, 30], 0), 10);
  assert.equal(percentile([10, 20, 30], 0.5), 20);
  assert.equal(percentile([10, 20, 30], 1), 30);
  assert.equal(percentile([], 0.5), null);
});

test('bootstrapMean validates replicates, rng range, and array integrity', () => {
  const rng = mulberry32(42);
  for (const badReps of [
    0,
    -0,
    -5,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    2_000_000,
  ]) {
    assert.throws(() => bootstrapMean([1, 2, 3], rng, badReps), RangeError);
  }
  assert.throws(() => bootstrapMean([1, 2, 3], null, 10), TypeError);
  assert.throws(() => bootstrapMean([1, 2, 3], () => 1, 5), RangeError);
  assert.throws(() => bootstrapMean([1, 2, 3], () => -0.1, 5), RangeError);
  assert.throws(
    () => bootstrapMean([1, 2, 3], () => Number.NaN, 5),
    RangeError
  );

  const rev = Proxy.revocable([1, 2], {});
  rev.revoke();
  assert.throws(() => bootstrapMean(rev.proxy, rng, 5), TypeError);
  assert.throws(() => summarize(rev.proxy), TypeError);
  assert.throws(() => latencyQuantiles(rev.proxy), TypeError);

  const res = bootstrapMean([1, 2, 3], mulberry32(7), 20);
  assert.equal(res.n, 3);
  assert.equal(res.mean, 2);
  assert.equal(typeof res.ci95[0], 'number');
  assert.equal(typeof res.ci95[1], 'number');
});

test('round normalizes negative zero and validates digits including -0', () => {
  const result = round(-0.00001, 4);
  assert.equal(Object.is(result, 0), true);
  assert.equal(Object.is(result, -0), false);
  assert.equal(Object.is(round(-0, 4), 0), true);
  for (const badDigits of [-1, -0, 1.5, Number.NaN, '2', 101]) {
    assert.throws(() => round(1.23, badDigits), RangeError);
  }
  assert.equal(round(1.23456, 3), 1.235);
  assert.equal(round(null, 4), null);
});
