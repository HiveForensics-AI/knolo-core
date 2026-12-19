import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/errors.js';
import { combinations, subsetCount } from '../dist/kite/counterfactual.js';

test('subsetCount uses exact BigInt arithmetic without floating-point precision loss', () => {
  // Exact sum_{k=0}^{19} C(60, k) = 3584203906519219 (< Number.MAX_SAFE_INTEGER),
  // which previously threw "Variant count is not an integer." due to intermediate float overflow.
  assert.equal(subsetCount(60, 19), 3584203906519219);
  assert.equal(subsetCount(56, 23), 8243588401946809);

  // Exceeding Number.MAX_SAFE_INTEGER still throws BOUND_EXCEEDED.
  assert.throws(
    () => subsetCount(60, 30),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );
});

test('subsetCount and combinations reject negative or non-integer bounds', () => {
  for (const bad of [-1, 1.5, NaN, Infinity]) {
    assert.throws(() => subsetCount(bad, 1), KiteError);
    assert.throws(() => subsetCount(5, bad), KiteError);
    assert.throws(() => combinations(['a', 'b', 'c'], bad), KiteError);
  }
  assert.deepEqual(combinations(['a', 'b'], 3), []);
  assert.deepEqual(combinations(['a', 'b'], 0), [[]]);
  assert.deepEqual(combinations(['a', 'b', 'c'], 2), [
    ['a', 'b'],
    ['a', 'c'],
    ['b', 'c'],
  ]);
});
