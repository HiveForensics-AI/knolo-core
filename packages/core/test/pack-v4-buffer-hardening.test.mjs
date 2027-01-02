import assert from 'node:assert/strict';
import test from 'node:test';
import { isPackV4 } from '../dist/pack.v4.js';

test('isPackV4 safely returns false on non-ArrayBuffer, fake byteLength objects, and detached ArrayBuffers', () => {
  assert.equal(isPackV4(null), false);
  assert.equal(isPackV4(undefined), false);
  assert.equal(isPackV4({ byteLength: 64 }), false);
  assert.equal(isPackV4(new Uint8Array(16)), false);

  const buf = new ArrayBuffer(16);
  new TextEncoder().encodeInto('KNLOV4\0\0', new Uint8Array(buf));
  assert.equal(isPackV4(buf), true);

  if (typeof buf.transfer === 'function') {
    buf.transfer();
    assert.equal(isPackV4(buf), false);
  }
});
