import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeScaleF16, encodeScaleF16 } from '../dist/semantic.js';

function nextUp(value) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value, false);
  const bits = view.getBigUint64(0, false);
  view.setBigUint64(0, value >= 0 ? bits + 1n : bits - 1n, false);
  return view.getFloat64(0, false);
}

function nextDown(value) {
  return -nextUp(-value);
}

test('encodeScaleF16 does not spuriously overflow finite values strictly below 65520', () => {
  for (const finiteNearMax of [65519.999, 65519.998046875, nextDown(65520)]) {
    assert.equal(
      encodeScaleF16(finiteNearMax),
      0x7bff,
      `expected ${finiteNearMax} to round to max finite f16 (65504)`
    );
    assert.equal(decodeScaleF16(encodeScaleF16(finiteNearMax)), 65504);

    assert.equal(
      encodeScaleF16(-finiteNearMax),
      0xfbff,
      `expected ${-finiteNearMax} to round to min finite f16 (-65504)`
    );
    assert.equal(decodeScaleF16(encodeScaleF16(-finiteNearMax)), -65504);
  }
  assert.equal(encodeScaleF16(65520), 0x7c00);
  assert.equal(encodeScaleF16(-65520), 0xfc00);
});

test('encodeScaleF16 avoids float32 double-rounding around binary16 midpoints', () => {
  const cases = [
    [757.25 + 1e-9, 0x61eb, 757.5],
    [-(757.25 + 1e-9), 0xe1eb, -757.5],
    [nextUp(757.25), 0x61eb, 757.5],
    [nextDown(757.25), 0x61ea, 757],
    [0.011310577392578125 + 1e-12, 0x21cb, 0.01131439208984375],
    [nextUp(0.011310577392578125), 0x21cb, 0.01131439208984375],
    [nextDown(1 + 3 * 2 ** -11), 0x3c01, 1 + 2 ** -10],
    [1 + 3 * 2 ** -11, 0x3c02, 1 + 2 * 2 ** -10],
    [2 ** -25, 0x0000, 0],
    [nextUp(2 ** -25), 0x0001, 2 ** -24],
    [2 ** -25 + 2 ** -60, 0x0001, 2 ** -24],
    [-nextUp(2 ** -25), 0x8001, -(2 ** -24)],
    [nextDown(2 ** -14 - 2 ** -25), 0x03ff, 2 ** -14 - 2 ** -24],
    [2 ** -14 - 2 ** -25, 0x0400, 2 ** -14],
    [nextUp(2 ** -14 - 2 ** -25), 0x0400, 2 ** -14],
  ];

  for (const [value, expectedBits, expectedDecoded] of cases) {
    const bits = encodeScaleF16(value);
    assert.equal(bits, expectedBits, `value=${value}`);
    assert.equal(decodeScaleF16(bits), expectedDecoded, `value=${value}`);
  }
});

test('encodeScaleF16 matches exact nearest-even across every positive binary16 midpoint transition', () => {
  for (let code = 0; code < 0x7bff; code++) {
    const lo = decodeScaleF16(code);
    const hi = decodeScaleF16(code + 1);
    const mid = (lo + hi) / 2;
    const expectedTie = (code & 1) === 0 ? code : code + 1;
    assert.equal(
      encodeScaleF16(mid),
      expectedTie,
      `tie code=0x${code.toString(16)}`
    );
    assert.equal(
      encodeScaleF16(nextDown(mid)),
      code,
      `below code=0x${code.toString(16)}`
    );
    assert.equal(
      encodeScaleF16(nextUp(mid)),
      code + 1,
      `above code=0x${code.toString(16)}`
    );
  }
});
