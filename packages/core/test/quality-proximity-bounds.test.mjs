import assert from 'node:assert/strict';
import test from 'node:test';
import {
  minCoverSpan,
  proximityMultiplier,
} from '../dist/quality/proximity.js';

test('proximityMultiplier stays finite and neutral for negative or non-finite inputs', () => {
  assert.equal(proximityMultiplier(-1), 1);
  assert.equal(proximityMultiplier(-5), 1);
  assert.equal(proximityMultiplier(Number.NaN), 1);
  assert.equal(proximityMultiplier(Number.POSITIVE_INFINITY), 1);
  assert.equal(proximityMultiplier(2, Number.NaN), 1);
  assert.equal(proximityMultiplier(2, -0.5), 1);
  assert.equal(proximityMultiplier(null), 1);
  assert.equal(proximityMultiplier(0, 0.15), 1.15);
  assert.equal(proximityMultiplier(2, 0.15), 1.05);
});

test('minCoverSpan ignores non-finite positions without looping forever and preserves finite spans', () => {
  assert.equal(
    minCoverSpan(
      new Map([
        [1, [Number.NaN, 5, Number.POSITIVE_INFINITY]],
        [2, [3, Number.NEGATIVE_INFINITY]],
      ])
    ),
    2
  );
  assert.equal(minCoverSpan(new Map([[1, [Number.NaN]], [2, [3]]])), null);
  assert.equal(
    minCoverSpan(
      new Map([
        [1, [10, 1, 20]],
        [2, [4, 12]],
      ])
    ),
    2
  );
  assert.equal(minCoverSpan(new Map()), null);
});
