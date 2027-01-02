import assert from 'node:assert/strict';
import test from 'node:test';
import { cosineSimilarity, normalizeVector } from '../dist/semantic/cosine.js';

test('normalizeVector reads plain array elements once so mutating getters cannot inject NaN', () => {
  let reads = 0;
  const vec = [];
  Object.defineProperty(vec, '0', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 3 : Number.NaN;
    },
  });
  Object.defineProperty(vec, '1', { enumerable: true, value: 4 });
  const out = normalizeVector(vec);
  assert.equal(reads, 1);
  assert.ok(Math.abs(out[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(out[1] - 0.8) < 1e-6);
});

test('normalizeVector and cosineSimilarity ignore shadowed length on TypedArray views', () => {
  const a = new Float32Array([3, 4]);
  Object.defineProperty(a, 'length', { value: 1 });
  const norm = normalizeVector(a);
  assert.equal(norm.length, 2);
  assert.ok(Math.abs(norm[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(norm[1] - 0.8) < 1e-6);

  const sim = cosineSimilarity(a, new Float32Array([3, 4]));
  assert.ok(Math.abs(sim - 1) < 1e-6);
});
