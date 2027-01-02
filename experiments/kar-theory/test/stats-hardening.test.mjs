import assert from 'node:assert/strict';
import test from 'node:test';
import { bootstrapMean, mulberry32, percentile, round } from '../src/stats.mjs';

test('stats helpers validate bounds and preserve deterministic outputs', () => {
  assert.equal(percentile([10, 20, 30], 0.5), 20);
  assert.throws(() => percentile([1, 2], -0.1), RangeError);
  assert.throws(() => percentile([1, 2], 1.5), RangeError);
  assert.throws(() => percentile([1, 2], Number.NaN), RangeError);

  const rng = mulberry32(42);
  const res = bootstrapMean([1, 2, 3], rng, 10);
  assert.equal(res.n, 3);
  assert.throws(() => bootstrapMean([1, 2], rng, 0), RangeError);
  assert.throws(() => bootstrapMean([1, 2], null, 10), TypeError);

  assert.equal(round(1.23456, 2), 1.23);
  assert.throws(() => round(1.23, -1), RangeError);
  assert.throws(() => round(1.23, 20), RangeError);
});
