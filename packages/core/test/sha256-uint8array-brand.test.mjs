import assert from 'node:assert/strict';
import test from 'node:test';
import { sha256Hex } from '../dist/utils/sha256.js';

const ABC_DIGEST =
  'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

test('sha256Hex rejects non-Uint8Array typed arrays and DataView', () => {
  const invalidViews = [
    new Int32Array([0x61, 0x62, 0x63]),
    new Uint16Array([0x61, 0x62, 0x63]),
    new Float32Array([1, 2, 3]),
    new BigInt64Array([1n, 2n]),
    new Uint8ClampedArray([0x61, 0x62, 0x63]),
    new DataView(new Uint8Array([0x61, 0x62, 0x63]).buffer),
  ];
  for (const view of invalidViews) {
    assert.throws(() => sha256Hex(view), {
      name: 'TypeError',
      message: /must be a Uint8Array/,
    });
  }
});

test('sha256Hex accepts genuine Uint8Array views even with shadowed Symbol.toStringTag', () => {
  const u8 = new Uint8Array([0x61, 0x62, 0x63]);
  Object.defineProperty(u8, Symbol.toStringTag, { value: 'NotUint8Array' });
  assert.equal(sha256Hex(u8), ABC_DIGEST);
  assert.equal(sha256Hex(u8.subarray(0, 3)), ABC_DIGEST);
});
