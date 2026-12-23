import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  decodeScaleF16,
  encodeScaleF16,
  quantizeEmbeddingInt8L2Norm,
} from '../dist/index.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

test('quantizeEmbeddingInt8L2Norm uses intrinsic TypedArray slots, rejects detached buffers, and blocks sparse prototype holes', () => {
  const cross = vm.runInNewContext('new Float32Array([3, 4])');
  const qCross = quantizeEmbeddingInt8L2Norm(cross);
  assert.equal(qCross.q.length, 2);
  assert.ok(qCross.scale > 0);

  // Shadowed length on Float32Array must not override intrinsic slot length.
  const shadowed = new Float32Array([3, 4]);
  Object.defineProperty(shadowed, 'length', { value: 0 });
  const qShadow = quantizeEmbeddingInt8L2Norm(shadowed);
  assert.equal(qShadow.q.length, 2);
  assert.deepEqual([...qShadow.q], [...qCross.q]);

  // Detached backing buffer must throw TypeError on Node 20 and Node 22.
  const ab = new ArrayBuffer(8);
  const detached = new Float32Array(ab);
  detachArrayBuffer(ab);
  assert.throws(() => quantizeEmbeddingInt8L2Norm(detached), /detached/i);

  // Sparse array with local prototype hole leak must not inherit prototype values.
  const localProto = Object.create(Array.prototype);
  localProto[1] = 4;
  const sparse = Object.setPrototypeOf([3, ,], localProto);
  assert.deepEqual([...quantizeEmbeddingInt8L2Norm(sparse).q], [0, 0]);
  assert.equal(quantizeEmbeddingInt8L2Norm(sparse).scale, 0);

  // Mid-snapshot array length mutation throws TypeError.
  const mutArr = [3, 4];
  Object.defineProperty(mutArr, 1, {
    enumerable: true,
    get() {
      mutArr.length = 1;
      return 4;
    },
  });
  assert.throws(() => quantizeEmbeddingInt8L2Norm(mutArr), /mutated/i);

  // Revoked Proxy throws TypeError.
  const revoked = Proxy.revocable([3, 4], {});
  revoked.revoke();
  assert.throws(() => quantizeEmbeddingInt8L2Norm(revoked.proxy), TypeError);
});

test('encodeScaleF16 rounds ties to nearest even and decodeScaleF16 rejects -0', () => {
  // Exact halfway tie between 1.0 (0x3c00, even) and 1.0 + 2^-10 (0x3c01, odd) rounds to even 0x3c00.
  assert.equal(encodeScaleF16(1 + Math.pow(2, -11)), 0x3c00);
  // Exact halfway tie between 1.0 + 2^-10 (0x3c01, odd) and 1.0 + 2*2^-10 (0x3c02, even) rounds to even 0x3c02.
  assert.equal(encodeScaleF16(1 + Math.pow(2, -10) + Math.pow(2, -11)), 0x3c02);
  // Exact halfway tie for subnormal 0 (even) vs 2^-24 (odd): 2^-25 rounds to even 0x0000.
  assert.equal(encodeScaleF16(Math.pow(2, -25)), 0x0000);
  // Exact halfway tie for subnormal 2^-24 (odd) vs 2*2^-24 (even): 1.5 * 2^-24 rounds to even 0x0002.
  assert.equal(encodeScaleF16(1.5 * Math.pow(2, -24)), 0x0002);

  assert.throws(() => decodeScaleF16(-0), RangeError);
  assert.equal(decodeScaleF16(0x3c00), 1);
});
