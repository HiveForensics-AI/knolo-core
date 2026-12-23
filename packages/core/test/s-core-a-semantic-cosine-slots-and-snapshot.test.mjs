import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { cosineSimilarity, normalizeVector } from '../dist/index.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

test('normalizeVector and cosineSimilarity use intrinsic TypedArray slots and reject spoofed/detached views', () => {
  const cross = vm.runInNewContext('new Float32Array([3, 4])');
  const unit = normalizeVector(cross);
  assert.ok(Math.abs(unit[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(unit[1] - 0.8) < 1e-6);

  // Tag-spoofed DataView and BigInt64Array must still be rejected via intrinsic brand.
  const spoofedDv = new DataView(new ArrayBuffer(8));
  Object.defineProperty(spoofedDv, Symbol.toStringTag, { value: 'Float32Array' });
  assert.throws(() => normalizeVector(spoofedDv), TypeError);
  assert.throws(() => cosineSimilarity(spoofedDv, unit), TypeError);

  const spoofedBig = new BigInt64Array([1n, 2n]);
  Object.defineProperty(spoofedBig, Symbol.toStringTag, { value: 'Float32Array' });
  assert.throws(() => normalizeVector(spoofedBig), TypeError);

  // Shadowed length on Float32Array must not override intrinsic slot values.
  const shadowed = new Float32Array([3, 4]);
  Object.defineProperty(shadowed, 'length', { value: 0 });
  const shadowedUnit = normalizeVector(shadowed);
  assert.equal(shadowedUnit.length, 2);
  assert.ok(Math.abs(shadowedUnit[0] - 0.6) < 1e-6);

  // Detached backing buffer must throw TypeError cleanly on Node 20 and Node 22.
  const ab = new ArrayBuffer(8);
  const detached = new Float32Array(ab);
  detachArrayBuffer(ab);
  assert.throws(() => normalizeVector(detached), /detached/i);
  assert.throws(() => cosineSimilarity(detached, unit), /detached/i);
});

test('normalizeVector and cosineSimilarity snapshot array elements once and ignore sparse local-prototype holes', () => {
  // TOCTOU getter on array element must be read exactly once in normalizeVector.
  let reads = 0;
  const toctou = [3, 4];
  Object.defineProperty(toctou, 0, {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 3 : Number.NaN;
    },
  });
  const unit = normalizeVector(toctou);
  assert.equal(reads, 1);
  assert.ok(Math.abs(unit[0] - 0.6) < 1e-6);

  // Sparse array with local prototype hole leak must not inherit prototype values.
  const localProto = Object.create(Array.prototype);
  localProto[1] = 4;
  const sparse = Object.setPrototypeOf([3, ,], localProto);
  assert.deepEqual([...normalizeVector(sparse)], [0, 0]);
  assert.equal(cosineSimilarity(sparse, [1, 1]), 0);

  // Mid-snapshot length mutation throws TypeError.
  const mutArr = [1, 2];
  Object.defineProperty(mutArr, 1, {
    enumerable: true,
    get() {
      mutArr.length = 1;
      return 2;
    },
  });
  assert.throws(() => normalizeVector(mutArr), /mutated/i);

  // Revoked proxy fails closed with TypeError.
  const revoked = Proxy.revocable([1, 2], {});
  revoked.revoke();
  assert.throws(() => normalizeVector(revoked.proxy), TypeError);
});
