import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';

test('VqfByteWriter rejects non-Uint8Array writeBytes inputs and -0 numeric values atomically', () => {
  const writer = new VqfByteWriter(32);
  writer.writeByte(7);

  for (const bad of [null, undefined, [1, 2], 'ab', new Uint16Array(2), { length: 1, 0: 1 }]) {
    assert.throws(() => writer.writeBytes(bad), TypeError);
    assert.equal(writer.length, 1);
  }
  assert.throws(() => writer.writeByte(-0), RangeError);
  assert.throws(() => writer.writeUint16LE(-0), RangeError);
  assert.throws(() => writer.writeUint32LE(-0), RangeError);
  assert.throws(() => writer.writeUint64LE(-0), RangeError);
  assert.throws(() => writer.writeUVarint(-0), RangeError);
  assert.equal(writer.length, 1);
  assert.deepEqual(writer.finish(), Uint8Array.of(7));
});
