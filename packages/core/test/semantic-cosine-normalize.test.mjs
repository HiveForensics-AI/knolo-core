import assert from 'node:assert/strict';
import test from 'node:test';
import { cosineSimilarity } from '../dist/index.js';

test('cosineSimilarity is scale-invariant and stays within [-1, 1]', () => {
  assert.equal(cosineSimilarity(new Float32Array([2, 0]), new Float32Array([1, 0])), 1);
  assert.equal(cosineSimilarity(new Float32Array([-3, 0]), new Float32Array([1, 0])), -1);
  assert.equal(cosineSimilarity(new Float32Array([0, 5]), new Float32Array([1, 0])), 0);
  const diagonal = cosineSimilarity(
    new Float32Array([100, 100]),
    new Float32Array([1, 0])
  );
  assert.ok(Math.abs(diagonal - Math.SQRT1_2) < 1e-6, `got ${diagonal}`);
  // Scaling either input must not change the result.
  const base = cosineSimilarity(new Float64Array([3, 4]), new Float64Array([4, -3]));
  const scaled = cosineSimilarity(
    new Float64Array([300, 400]),
    new Float64Array([0.04, -0.03])
  );
  assert.ok(Math.abs(base - scaled) < 1e-12, `${base} vs ${scaled}`);
  assert.equal(base, 0);
});

test('cosineSimilarity handles zero and extreme-magnitude vectors', () => {
  assert.equal(cosineSimilarity(new Float32Array([0, 0]), new Float32Array([1, 0])), 0);
  assert.equal(cosineSimilarity(new Float32Array([1, 0]), new Float32Array([0, 0])), 0);
  const large = cosineSimilarity(
    new Float64Array([1e200, 1e200]),
    new Float64Array([1, 0])
  );
  assert.ok(Math.abs(large - Math.SQRT1_2) < 1e-12, `got ${large}`);
  const tiny = cosineSimilarity(
    new Float64Array([1e-200, 1e-200]),
    new Float64Array([1, 0])
  );
  assert.ok(Math.abs(tiny - Math.SQRT1_2) < 1e-12, `got ${tiny}`);
});
