import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeSpeedup,
  maxSample,
  percentile,
  summarize,
} from '../scripts/bench-kar.mjs';

test('W6-BUG-09: computeSpeedup guards zero-median division, overflow, non-finite inputs, and -0', () => {
  assert.equal(computeSpeedup(10, 2), 5);
  assert.equal(computeSpeedup(10, 3), 3.33);
  assert.equal(Object.is(computeSpeedup(0, 2), 0), true);

  // Zero-median denominator must return null instead of Infinity or NaN.
  assert.equal(computeSpeedup(10, 0), null);
  assert.equal(computeSpeedup(0, 0), null);
  assert.equal(computeSpeedup(10, -0), null);
  assert.equal(computeSpeedup(-0, 2), null);
  assert.equal(computeSpeedup(10, -1), null);
  assert.equal(computeSpeedup(-5, 2), null);
  assert.equal(computeSpeedup(Number.NaN, 2), null);
  assert.equal(computeSpeedup(10, Number.POSITIVE_INFINITY), null);
  // Overflowing division must return null instead of Infinity.
  assert.equal(computeSpeedup(1e308, 1e-308), null);
});

test('W6-BUG-09: maxSample and summarize handle large arrays without Math.max spread stack overflow', () => {
  // 250,000 samples exceeds V8 call-stack argument limit for Math.max(...samples).
  const count = 250_000;
  const large = new Array(count);
  for (let i = 0; i < count; i += 1) {
    large[i] = i * 0.001;
  }
  assert.equal(maxSample(large), (count - 1) * 0.001);
  const summary = summarize(large);
  assert.equal(summary.max, Number(((count - 1) * 0.001).toFixed(3)));
  assert.equal(summary.p50, 124.999);
  assert.equal(summary.p95, 237.499);
  assert.equal(Number.isFinite(summary.p50), true);
  assert.equal(Number.isFinite(summary.p95), true);
  assert.equal(Number.isFinite(summary.max), true);
});

test('W6-BUG-09: rejects empty, sparse, non-finite, -0, revoked Proxy inputs and never leaks -0', () => {
  assert.throws(() => maxSample([]), RangeError);
  assert.throws(() => summarize([]), RangeError);
  assert.throws(() => percentile([], 50), RangeError);

  assert.throws(() => summarize([1, Number.NaN, 2]), RangeError);
  assert.throws(() => summarize([1, Number.POSITIVE_INFINITY]), RangeError);
  assert.throws(() => summarize([1, -0]), RangeError);
  assert.throws(() => percentile([1, 2, 3], -0), RangeError);
  assert.throws(() => percentile([1, 2, 3], 101), RangeError);
  assert.throws(() => percentile([1, 2, 3], -1), RangeError);
  assert.throws(() => percentile([1, 2, 3], Number.NaN), RangeError);

  // Sparse array must be rejected.
  const sparse = [1];
  sparse[3] = 4;
  assert.throws(() => summarize(sparse), RangeError);

  // Revoked Proxy must fail closed cleanly.
  const { proxy: revoked, revoke } = Proxy.revocable([1, 2], {});
  revoke();
  assert.throws(() => summarize(revoked), TypeError);
  assert.throws(() => maxSample(revoked), TypeError);
  assert.throws(() => percentile(revoked, 50), TypeError);

  // Rounding tiny negative heap deltas must not leak -0.
  const tinyNeg = summarize([-0.0001, -0.0002]);
  assert.equal(Object.is(tinyNeg.p50, 0), true);
  assert.equal(Object.is(tinyNeg.p95, 0), true);
  assert.equal(Object.is(tinyNeg.max, 0), true);
});
