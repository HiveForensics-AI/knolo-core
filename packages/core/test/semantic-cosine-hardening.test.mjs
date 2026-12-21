import assert from 'node:assert/strict';
import test from 'node:test';
import { cosineSimilarity, normalizeVector } from '../dist/index.js';

test('isNumericVector rejects Symbol.toStringTag-spoofed DataView and BigInt typed arrays', () => {
  const spoofedDataView = new DataView(new ArrayBuffer(8));
  Object.defineProperty(spoofedDataView, Symbol.toStringTag, { value: 'Float32Array' });

  const spoofedBigInt64 = new BigInt64Array([1n, 2n]);
  Object.defineProperty(spoofedBigInt64, Symbol.toStringTag, { value: 'Float32Array' });

  const spoofedBigUint64 = new BigUint64Array([1n, 2n]);
  Object.defineProperty(spoofedBigUint64, Symbol.toStringTag, { value: 'Float32Array' });

  for (const invalid of [spoofedDataView, spoofedBigInt64, spoofedBigUint64]) {
    assert.throws(() => normalizeVector(invalid), TypeError);
    assert.throws(() => cosineSimilarity(invalid, new Float32Array([1, 2])), TypeError);
    assert.throws(() => cosineSimilarity(new Float32Array([1, 2]), invalid), TypeError);
  }
});

test('normalizeVector canonicalizes negative values that underflow to -0 in Float32Array', () => {
  const out = normalizeVector(new Float64Array([-1e-50, 1]));
  assert.equal(out[0], 0);
  assert.equal(Object.is(out[0], -0), false);
  assert.equal(out[1], 1);
});

test('cosineSimilarity normalizes non-unit vectors and scales extreme magnitudes without overflow or underflow', () => {
  const sameNonUnit = cosineSimilarity(new Float32Array([3, 4]), new Float32Array([3, 4]));
  assert.ok(Math.abs(sameNonUnit - 1) < 1e-6, `expected ~1, got ${sameNonUnit}`);

  const oppositeNonUnit = cosineSimilarity(new Float32Array([3, 4]), new Float32Array([-6, -8]));
  assert.ok(Math.abs(oppositeNonUnit + 1) < 1e-6, `expected ~-1, got ${oppositeNonUnit}`);

  const huge = cosineSimilarity(new Float64Array([1e200, 1e200]), new Float64Array([1e200, 1e200]));
  assert.ok(Math.abs(huge - 1) < 1e-6, `expected ~1 for 1e200, got ${huge}`);

  const tiny = cosineSimilarity(new Float64Array([1e-200, 1e-200]), new Float64Array([1e-200, 1e-200]));
  assert.ok(Math.abs(tiny - 1) < 1e-6, `expected ~1 for 1e-200, got ${tiny}`);
});
