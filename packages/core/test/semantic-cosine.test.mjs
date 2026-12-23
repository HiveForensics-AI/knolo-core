import assert from 'node:assert/strict';
import test from 'node:test';
import { cosineSimilarity, normalizeVector } from '../dist/index.js';

test('normalizeVector avoids NaN outputs on non-finite inputs and canonicalizes -0', () => {
  const infNorm = normalizeVector(new Float32Array([Number.POSITIVE_INFINITY, 1]));
  assert.deepEqual([...infNorm], [0, 0]);
  assert.ok(infNorm.every((v) => Number.isFinite(v)));

  const negInfNorm = normalizeVector(new Float32Array([Number.NEGATIVE_INFINITY, 2]));
  assert.deepEqual([...negInfNorm], [0, 0]);

  const nanNorm = normalizeVector(new Float32Array([Number.NaN, 1]));
  assert.deepEqual([...nanNorm], [0, 0]);

  const negZeroNorm = normalizeVector(new Float32Array([1, -0]));
  assert.equal(Object.is(negZeroNorm[1], -0), false);
  assert.equal(negZeroNorm[0], 1);

  const unit = normalizeVector(new Float32Array([3, 4]));
  assert.ok(Math.abs(unit[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(unit[1] - 0.8) < 1e-6);

  const large = normalizeVector(new Float64Array([1e200, 1e200]));
  assert.ok(Math.abs(large[0] - Math.SQRT1_2) < 1e-6);
  assert.ok(Math.abs(large[1] - Math.SQRT1_2) < 1e-6);

  const tiny = normalizeVector(new Float64Array([1e-200, 1e-200]));
  assert.ok(Math.abs(tiny[0] - Math.SQRT1_2) < 1e-6);
  assert.ok(Math.abs(tiny[1] - Math.SQRT1_2) < 1e-6);
});

test('cosineSimilarity returns 0 on non-finite elements, avoids -0, and rejects invalid inputs', () => {
  assert.equal(cosineSimilarity(new Float32Array([Number.NaN, 1]), new Float32Array([1, 0])), 0);
  assert.equal(cosineSimilarity(new Float32Array([Number.POSITIVE_INFINITY, 0]), new Float32Array([1, 0])), 0);
  const dotNegZero = cosineSimilarity(new Float32Array([-0, 0]), new Float32Array([1, 1]));
  assert.equal(Object.is(dotNegZero, -0), false);
  assert.equal(dotNegZero, 0);

  for (const invalid of [null, undefined, 'hello', () => {}, { length: -5 }, new DataView(new ArrayBuffer(4))]) {
    assert.throws(() => normalizeVector(invalid), TypeError);
    assert.throws(() => cosineSimilarity(invalid, new Float32Array([1])), TypeError);
  }
  assert.throws(() => cosineSimilarity('ab', 'cd'), TypeError);
});
