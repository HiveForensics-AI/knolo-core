import assert from 'node:assert/strict';
import test from 'node:test';
import { minCoverSpan } from '../dist/quality/proximity.js';

test('minCoverSpan returns null instead of Infinity on extreme finite positions and survives malformed inputs', () => {
  assert.equal(
    minCoverSpan(
      new Map([
        [1, [-1e308]],
        [2, [1e308]],
      ])
    ),
    null
  );
  // Overflowing pair is skipped while finite pair still yields valid span.
  assert.equal(
    minCoverSpan(
      new Map([
        [1, [-1e308, 10]],
        [2, [15, 1e308]],
      ])
    ),
    5
  );

  for (const bad of [
    {},
    [1, 2],
    'not-a-map',
    new Map([
      [1, [1]],
      [2, null],
    ]),
    new Map([
      [1, [1]],
      [2, '12'],
    ]),
  ]) {
    assert.equal(minCoverSpan(bad), null);
  }

  // Own sparse array holes ignore inherited numeric properties without mutating Array.prototype.
  class SparseWithInheritedZero extends Array {}
  Object.defineProperty(SparseWithInheritedZero.prototype, '0', {
    value: 11,
    configurable: true,
    writable: true,
  });
  const sparse = new SparseWithInheritedZero(2);
  sparse[1] = 10;
  assert.equal(Array.isArray(sparse), true);
  assert.equal(Object.prototype.hasOwnProperty.call(sparse, 0), false);
  assert.equal(sparse[0], 11);
  assert.equal(
    minCoverSpan(
      new Map([
        [1, sparse],
        [2, [12]],
      ])
    ),
    2
  );
  const allHoles = new SparseWithInheritedZero(2);
  assert.equal(minCoverSpan(new Map([[1, allHoles]])), null);

  assert.equal(minCoverSpan(new Map([[1, [5]]])), 0);
});
