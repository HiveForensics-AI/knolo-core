import assert from 'node:assert/strict';
import test from 'node:test';
import { cosineSimilarity, normalizeVector } from '../dist/semantic/cosine.js';

test('normalizeVector and cosineSimilarity reject spoofed DataView/BigInt64Array, detached buffers, and sparse arrays', () => {
  const unit = normalizeVector(new Float32Array([3, 4]));
  assert.ok(Math.abs(cosineSimilarity(unit, unit) - 1) < 1e-5);

  const spoofedDataView = new DataView(new ArrayBuffer(8));
  Object.defineProperty(spoofedDataView, Symbol.toStringTag, { value: 'Float32Array' });
  assert.throws(() => normalizeVector(spoofedDataView), TypeError);
  assert.throws(() => cosineSimilarity(spoofedDataView, unit), TypeError);

  const spoofedBigInt = new BigInt64Array(2);
  Object.defineProperty(spoofedBigInt, Symbol.toStringTag, { value: 'Float32Array' });
  assert.throws(() => normalizeVector(spoofedBigInt), TypeError);

  const sparse = [1, , 3];
  assert.throws(() => normalizeVector(sparse), TypeError);
  assert.throws(() => cosineSimilarity(sparse, [1, 2, 3]), TypeError);

  const ab = new ArrayBuffer(8);
  const detachedView = new Float32Array(ab);
  if (typeof ab.transfer === 'function') {
    ab.transfer();
    assert.throws(() => normalizeVector(detachedView), TypeError);
  }
});
