import assert from 'node:assert/strict';
import test from 'node:test';
import { knsDistance, knsSignature } from '../dist/quality/signature.js';

test('knsDistance reduces modular differences instead of returning negative distances', () => {
  const dist = knsDistance([0, 0, 0], [300, 0, 0]);
  assert.ok(dist >= 0 && dist <= 1, `expected non-negative bounded distance, got ${dist}`);
  assert.equal(dist, (43 / 257) / 3);
  assert.equal(knsDistance([0, 0, 0], [257, 263, 269]), 0);
  assert.equal(knsDistance([-1, 0, 0], [0, 0, 0]), (1 / 257) / 3);
  const extreme = knsDistance([1e308, 0, 0], [-1e308, 0, 0]);
  assert.ok(Number.isFinite(extreme) && extreme >= 0 && extreme <= 0.5, `expected finite bounded distance, got ${extreme}`);

  const a = knsSignature('alpha document');
  const b = knsSignature('beta document');
  assert.equal(knsDistance(a, a), 0);
  assert.equal(knsDistance(a, b), knsDistance(b, a));
});

test('knsSignature and knsDistance reject invalid types, sparse tuples, and non-finite coordinates', () => {
  for (const bad of [null, undefined, 123, {}]) {
    assert.throws(() => knsSignature(bad), TypeError);
  }
  assert.throws(() => knsDistance([0, 0], [0, 0, 0]), TypeError);
  assert.throws(() => knsDistance(null, [0, 0, 0]), TypeError);
  assert.throws(() => knsDistance([Number.NaN, 0, 0], [0, 0, 0]), RangeError);
  assert.throws(() => knsDistance([0, Number.POSITIVE_INFINITY, 0], [0, 0, 0]), RangeError);
  const sparse = new Array(3);
  sparse[1] = 0;
  sparse[2] = 0;
  assert.throws(() => knsDistance(sparse, [0, 0, 0]), RangeError);
});
