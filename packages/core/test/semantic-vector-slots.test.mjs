import assert from 'node:assert/strict';
import test from 'node:test';
import { quantizeEmbeddingInt8L2Norm } from '../dist/index.js';

test('quantizeEmbeddingInt8L2Norm rejects detached typed arrays even when buffer and length are shadowed', () => {
  const ab = new ArrayBuffer(8);
  const detached = new Float32Array(ab);
  detached.set([3, 4]);
  structuredClone(ab, { transfer: [ab] });

  assert.throws(() => quantizeEmbeddingInt8L2Norm(detached), TypeError);

  const liveBuffer = new Float32Array([3, 4]).buffer;
  Object.defineProperty(detached, 'buffer', {
    configurable: true,
    get() {
      return liveBuffer;
    },
  });
  Object.defineProperty(detached, 'length', {
    configurable: true,
    value: 2,
  });
  const proto = Object.create(Float32Array.prototype);
  proto[0] = 3;
  proto[1] = 4;
  Object.setPrototypeOf(detached, proto);

  assert.throws(() => quantizeEmbeddingInt8L2Norm(detached), TypeError);
});

test('quantizeEmbeddingInt8L2Norm reads intrinsic typed-array length when length is shadowed', () => {
  const shadowed = new Float32Array([3, 4]);
  Object.defineProperty(shadowed, 'length', {
    configurable: true,
    value: 4,
  });

  const result = quantizeEmbeddingInt8L2Norm(shadowed);
  assert.deepEqual([...result.q], [95, 127]);
  assert.ok(result.scale > 0);
});

test('quantizeEmbeddingInt8L2Norm ignores inherited elements on sparse array prototypes', () => {
  const sparse = [3];
  sparse.length = 2;
  const proto = Object.create(Array.prototype);
  proto[1] = 4;
  Object.setPrototypeOf(sparse, proto);

  const result = quantizeEmbeddingInt8L2Norm(sparse);
  assert.deepEqual([...result.q], [0, 0]);
  assert.equal(result.scale, 0);
});
