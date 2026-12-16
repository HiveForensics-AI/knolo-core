import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeScaleF16,
  encodeScaleF16,
  quantizeEmbeddingInt8L2Norm,
} from '../dist/semantic.js';

test('encodeScaleF16 carries mantissa rounding overflow into halfExp instead of halving the value', () => {
  const cases = [
    [0.00781249, 0x2000, 0.0078125],
    [0.99999, 0x3c00, 1.0],
    [1.9999, 0x4000, 2.0],
    [3.9999, 0x4400, 4.0],
    [-1.9999, 0xc000, -2.0],
    [65535, 0x7c00, Infinity],
    [-65535, 0xfc00, -Infinity],
  ];
  for (const [input, expectedBits, expectedDecoded] of cases) {
    const bits = encodeScaleF16(input);
    assert.equal(bits, expectedBits, `input=${input}`);
    assert.equal(decodeScaleF16(bits), expectedDecoded, `input=${input}`);
  }
});

test('encodeScaleF16/decodeScaleF16 stays within float16 precision across realistic L2 quantization scales', () => {
  const embedding = new Float32Array([0.992187, 0.12476, 0, 0]);
  const { scale } = quantizeEmbeddingInt8L2Norm(embedding);
  const decoded = decodeScaleF16(encodeScaleF16(scale));
  const relError = Math.abs(decoded - scale) / scale;
  assert.ok(relError < 0.002, `unexpected relative error ${relError}`);
});
