import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { cosineSimilarity, normalizeVector } from '../dist/semantic/cosine.js';

test('normalizeVector and cosineSimilarity read array elements once and reject mid-traversal length mutation', () => {
  // Getter changing between passes previously corrupted normalization into NaN or non-unit outputs.
  let reads = 0;
  const toctouArr = [0, 4];
  Object.defineProperty(toctouArr, 0, {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 3 : Number.NaN;
    },
  });
  const norm = normalizeVector(toctouArr);
  assert.equal(reads, 1);
  assert.ok(Math.abs(norm[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(norm[1] - 0.8) < 1e-6);

  // Getter mutating array length mid-traversal must throw TypeError.
  const growing = [1, 2];
  Object.defineProperty(growing, 0, {
    enumerable: true,
    get() {
      growing.push(3);
      return 1;
    },
  });
  assert.throws(() => normalizeVector(growing), TypeError);

  const shrinking = [1, 2];
  Object.defineProperty(shrinking, 0, {
    enumerable: true,
    get() {
      shrinking.pop();
      return 1;
    },
  });
  assert.throws(() => cosineSimilarity(shrinking, [1, 2]), TypeError);

  // cosineSimilarity reads each array element at most once and computes scale-invariant cosine.
  let cosReads = 0;
  const vecA = [0, 4];
  Object.defineProperty(vecA, 0, {
    enumerable: true,
    get() {
      cosReads += 1;
      return cosReads === 1 ? 3 : 999;
    },
  });
  assert.ok(Math.abs(cosineSimilarity(vecA, [1, 0]) - 0.6) < 1e-12);
  assert.equal(cosReads, 1);
});

test('normalizeVector and cosineSimilarity ignore shadowed TypedArray length/buffer properties and accept cross-realm views', () => {
  const raw = new Float32Array([3, 4]);
  Object.defineProperty(raw, 'length', { value: 0 });
  Object.defineProperty(raw, 'buffer', {
    get() {
      throw new Error('shadowed buffer getter must not run');
    },
  });
  const norm = normalizeVector(raw);
  assert.equal(norm.length, 2);
  assert.ok(Math.abs(norm[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(norm[1] - 0.8) < 1e-6);

  const crossA = vm.runInNewContext('new Float32Array([0.6, 0.8])');
  const crossB = vm.runInNewContext('new Float64Array([0.6, 0.8])');
  assert.ok(Math.abs(cosineSimilarity(crossA, crossB) - 1) < 1e-5);
});

test('normalizeVector and cosineSimilarity reject -0 and other invalid Proxy array lengths', () => {
  for (const badLen of [-0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const badProxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(() => normalizeVector(badProxy), TypeError);
    assert.throws(() => cosineSimilarity(badProxy, [1]), TypeError);
    assert.throws(() => cosineSimilarity([1], badProxy), TypeError);
  }
});
