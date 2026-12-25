import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkBufferLimit,
  VqfByteReader,
} from '../dist/compression/vqf1/byte_reader.js';

test('VqfByteReader rejects non-Uint8Array inputs and -0 limits/lengths/bounds', () => {
  assert.throws(() => checkBufferLimit(-0), RangeError);
  for (const bad of [null, undefined, 'abc', [1, 2], { length: 2, buffer: new ArrayBuffer(2), byteOffset: 0, byteLength: 2 }, new Int8Array(2)]) {
    assert.throws(() => new VqfByteReader(bad), TypeError);
  }
  assert.throws(() => new VqfByteReader(new Uint8Array(1), -0), RangeError);

  const reader = new VqfByteReader(Uint8Array.of(5, 6));
  assert.throws(() => reader.readBytes(-0), RangeError);
  assert.equal(reader.offset, 0);

  for (const badMax of [-0, -1, 1.5, NaN, Infinity, '5']) {
    assert.throws(() => reader.readUVarintNumber(badMax), RangeError);
    assert.equal(reader.offset, 0);
  }
  assert.equal(reader.readUVarintNumber(10), 5);
  assert.equal(reader.readByte(), 6);
  reader.assertFinished();
});
