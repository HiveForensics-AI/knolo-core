import assert from 'node:assert/strict';
import test from 'node:test';
import { minCoverSpan } from '../dist/quality/proximity.js';

test('minCoverSpan returns null instead of Infinity on extreme finite positions and survives malformed inputs', () => {
  assert.equal(
    minCoverSpan(new Map([[1, [-1e308]], [2, [1e308]]])),
    null
  );
  // Overflowing pair is skipped while finite pair still yields valid span.
  assert.equal(
    minCoverSpan(new Map([[1, [-1e308, 10]], [2, [15, 1e308]]])),
    5
  );

  for (const bad of [
    {},
    [1, 2],
    'not-a-map',
    new Map([[1, [1]], [2, null]]),
    new Map([[1, [1]], [2, '12']]),
  ]) {
    assert.equal(minCoverSpan(bad), null);
  }

  // Own sparse array holes ignore inherited numeric properties on Array.prototype.
  const sparse = new Array(2);
  sparse[1] = 10;
  Object.defineProperty(Array.prototype, '0', {
    value: 999,
    configurable: true,
    writable: true,
  });
  try {
    assert.equal(minCoverSpan(new Map([[1, sparse], [2, [12]]])), 2);
  } finally {
    delete Array.prototype[0];
  }

  assert.equal(minCoverSpan(new Map([[1, [5]]])), 0);
});
