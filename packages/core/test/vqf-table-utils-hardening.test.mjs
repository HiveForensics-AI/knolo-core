import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeString,
  encodeString,
  tableLimits,
} from '../dist/compression/vqf1/table_utils.js';

test('tableLimits requires plain options and own numeric properties', () => {
  assert.throws(() => tableLimits(null), TypeError);
  assert.throws(() => tableLimits([]), TypeError);
  const inherited = Object.create({ maxEntries: 1, maxBytes: 1 });
  assert.throws(() => tableLimits(inherited), TypeError);
  assert.deepEqual(tableLimits(Object.create(null)), {
    maxEntries: 1_000_000,
    maxBytes: 64 * 1024 * 1024,
  });
  assert.throws(() => tableLimits({ maxEntries: '10' }), RangeError);
});

test('encodeString rejects invalid maxBytes even for empty strings', () => {
  for (const limit of [-1, NaN, Infinity, 1.5]) {
    assert.throws(() => encodeString('', limit), RangeError);
    assert.throws(() => encodeString('abc', limit), RangeError);
  }
  assert.deepEqual(encodeString('', 0), new Uint8Array());
});

test('decodeString rejects non-Uint8Array and detached buffers', () => {
  const fake = Object.create(Uint8Array.prototype);
  for (const bad of [null, [0x41], 'A', new Uint16Array([0x41]), fake]) {
    assert.throws(() => decodeString(bad), TypeError);
  }
  const buf = new ArrayBuffer(1);
  const view = new Uint8Array(buf);
  if (typeof buf.transfer === 'function') {
    buf.transfer();
    assert.throws(() => decodeString(view), TypeError);
  }
  assert.equal(decodeString(Buffer.from('ok')), 'ok');
});
