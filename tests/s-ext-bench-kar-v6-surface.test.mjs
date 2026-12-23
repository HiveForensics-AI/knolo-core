import test from 'node:test';
import assert from 'node:assert/strict';
import { median, runBench, time } from '../scripts/bench-kar-v6-surface.mjs';

test('median averages the two middle elements for even-length inputs and rejects malformed inputs', () => {
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([10, 2, 8, 4]), 6);
  assert.equal(median([5, 1, 9]), 5);
  assert.throws(() => median([]), RangeError);
  assert.throws(() => median('not-array'), RangeError);
  assert.throws(() => median([1, Number.NaN, 3]), RangeError);
  assert.throws(() => median([1, Number.POSITIVE_INFINITY]), RangeError);
  const sparse = new Array(2);
  sparse[0] = 1;
  assert.throws(() => median(sparse), TypeError);
});

test('time and runBench validate counts/samples and return finite SATISFIED benchmark output', () => {
  assert.throws(() => time('not-fn', 2), TypeError);
  assert.throws(() => time(() => 1, 0), RangeError);
  assert.throws(() => time(() => 1, -0), RangeError);
  assert.throws(() => time(() => -1, 1), RangeError);
  assert.throws(() => time(() => Number.NaN, 1), RangeError);
  assert.throws(() => runBench(0), RangeError);

  const out = runBench(2);
  assert.equal(out.reps, 2);
  assert.equal(out.status, 'SATISFIED');
  assert.equal(Number.isFinite(out.compileMs), true);
  assert.equal(Number.isFinite(out.sessionMs), true);
  assert.equal(Number.isFinite(out.warmEvalMs), true);
  assert.equal(Number.isFinite(out.coldVerifyMs), true);
});
