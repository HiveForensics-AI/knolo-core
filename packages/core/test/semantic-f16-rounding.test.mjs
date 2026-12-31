import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeScaleF16, encodeScaleF16 } from '../dist/semantic.js';

test('encodeScaleF16 rounds exact halfway values to the nearest even binary16 code', () => {
  const cases = [
    [757.25, 0x61ea, 757],
    [-757.25, 0xe1ea, -757],
    [15092, 0x735e, 15088],
    [0.011310577392578125, 0x21ca, 0.0113067626953125],
  ];
  for (const [value, expectedBits, expectedDecoded] of cases) {
    const bits = encodeScaleF16(value);
    assert.equal(bits, expectedBits, `value=${value}`);
    assert.equal(decodeScaleF16(bits), expectedDecoded, `value=${value}`);
  }
});

test('encodeScaleF16 rounds subnormal halfway values and underflow to zero ties to even', () => {
  const cases = [
    [2 ** -25, 0x0000, 0],
    [-(2 ** -25), 0x8000, -0],
    [1.4901161193847656e-7, 0x0002, 1.1920928955078125e-7],
    [8.940696716308594e-8, 0x0002, 1.1920928955078125e-7],
    [2 ** -24, 0x0001, 5.960464477539063e-8],
  ];
  for (const [value, expectedBits, expectedDecoded] of cases) {
    const bits = encodeScaleF16(value);
    assert.equal(bits, expectedBits, `value=${value}`);
    const decoded = decodeScaleF16(bits);
    if (Object.is(expectedDecoded, -0)) {
      assert.equal(Object.is(decoded, -0), true, `value=${value}`);
    } else {
      assert.equal(decoded, expectedDecoded, `value=${value}`);
    }
  }
});

test('encodeScaleF16 rounds values above and below halfway correctly and preserves overflow', () => {
  const cases = [
    [757.25 + 0.0001, 0x61eb, 757.5],
    [757.25 - 0.0001, 0x61ea, 757],
    [65519, 0x7bff, 65504],
    [65520, 0x7c00, Infinity],
    [-65520, 0xfc00, -Infinity],
  ];
  for (const [value, expectedBits, expectedDecoded] of cases) {
    const bits = encodeScaleF16(value);
    assert.equal(bits, expectedBits, `value=${value}`);
    assert.equal(decodeScaleF16(bits), expectedDecoded, `value=${value}`);
  }
});
