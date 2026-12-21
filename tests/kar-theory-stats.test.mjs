import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bootstrapMean,
  mulberry32,
  percentile,
  round,
} from '../experiments/kar-theory/src/stats.mjs';

test('percentile rejects non-finite or out-of-range quantiles', () => {
  for (const badP of [Number.NaN, -0.1, 1.1, Number.POSITIVE_INFINITY, '0.5']) {
    assert.throws(() => percentile([1, 2, 3], badP), RangeError);
  }
  assert.equal(percentile([10, 20, 30], 0), 10);
  assert.equal(percentile([10, 20, 30], 0.5), 20);
  assert.equal(percentile([10, 20, 30], 1), 30);
  assert.equal(percentile([], 0.5), null);
});

test('bootstrapMean validates replicates and rng', () => {
  const rng = mulberry32(42);
  for (const badReps of [0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => bootstrapMean([1, 2, 3], rng, badReps), RangeError);
  }
  assert.throws(() => bootstrapMean([1, 2, 3], null, 10), TypeError);
  const res = bootstrapMean([1, 2, 3], mulberry32(7), 20);
  assert.equal(res.n, 3);
  assert.equal(res.mean, 2);
  assert.equal(typeof res.ci95[0], 'number');
  assert.equal(typeof res.ci95[1], 'number');
});

test('round normalizes negative zero and validates digits', () => {
  const result = round(-0.00001, 4);
  assert.equal(Object.is(result, 0), true);
  assert.equal(Object.is(result, -0), false);
  assert.equal(Object.is(round(-0, 4), 0), true);
  for (const badDigits of [-1, 1.5, Number.NaN, '2']) {
    assert.throws(() => round(1.23, badDigits), RangeError);
  }
  assert.equal(round(1.23456, 3), 1.235);
  assert.equal(round(null, 4), null);
});
