import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeScaleF16,
  encodeScaleF16,
  quantizeEmbeddingInt8L2Norm,
} from '../dist/index.js';

test('quantizeEmbeddingInt8L2Norm scales extreme magnitudes without overflow or underflow', () => {
  for (const vec of [
    new Float64Array([1e200, 1e200]),
    new Float64Array([1e-200, 1e-200]),
  ]) {
    const { q, scale } = quantizeEmbeddingInt8L2Norm(vec);
    assert.deepEqual([...q], [127, 127]);
    assert.ok(Math.abs(scale - Math.SQRT1_2 / 127) < 1e-6, `unexpected scale: ${scale}`);
  }
});

test('quantizeEmbeddingInt8L2Norm rejects non-numeric containers and returns zero vector on non-finite/non-number elements', () => {
  const spoofedDataView = new DataView(new ArrayBuffer(8));
  Object.defineProperty(spoofedDataView, Symbol.toStringTag, { value: 'Float32Array' });

  for (const invalid of [
    null,
    undefined,
    '12',
    { length: 2 },
    spoofedDataView,
    new BigInt64Array([1n, 2n]),
  ]) {
    assert.throws(() => quantizeEmbeddingInt8L2Norm(invalid), TypeError);
  }

  for (const badElems of [
    [1, '2'],
    [1, Number.NaN],
    [1, Number.POSITIVE_INFINITY],
    [1, null],
  ]) {
    const res = quantizeEmbeddingInt8L2Norm(badElems);
    assert.deepEqual([...res.q], [0, 0]);
    assert.equal(res.scale, 0);
  }
});

test('encodeScaleF16 and decodeScaleF16 validate types and uint16 bit bounds', () => {
  for (const bad of [null, undefined, '1', {}]) {
    assert.throws(() => encodeScaleF16(bad), TypeError);
    assert.throws(() => decodeScaleF16(bad), TypeError);
  }
  for (const outOfRange of [-1, 0x10000, 0x13c00, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => decodeScaleF16(outOfRange), RangeError);
  }
  assert.equal(decodeScaleF16(encodeScaleF16(1)), 1);
  assert.equal(decodeScaleF16(0x0000), 0);
  assert.equal(Number.isNaN(decodeScaleF16(0x7e00)), true);
});

test('quantization snapshots the embedding once instead of reading it per pass', () => {
  // A getter that reports 3 on the first read and 0 afterwards. Three separate
  // passes over the input used to see different values.
  let reads = 0;
  const flipping = [0, 0];
  Object.defineProperty(flipping, 0, {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? 3 : 0;
    },
  });
  const result = quantizeEmbeddingInt8L2Norm(flipping);
  assert.equal(result.scale > 0, true);
  assert.deepEqual([...result.q], [127, 0]);
});
