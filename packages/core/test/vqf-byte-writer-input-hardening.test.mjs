import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';

test('VqfByteWriter.writeBytes rejects non-Uint8Array inputs and detached buffers atomically', () => {
  const writer = new VqfByteWriter(16);
  writer.writeByte(7);
  for (const bad of [
    null,
    undefined,
    'abc',
    [1, 2],
    { length: 1 },
    new Uint16Array(1),
  ]) {
    assert.throws(() => writer.writeBytes(bad), TypeError, String(bad));
    assert.equal(writer.length, 1);
  }
  const ab = new ArrayBuffer(4);
  const view = new Uint8Array(ab);
  if (typeof ab.transfer === 'function') {
    ab.transfer();
    assert.throws(() => writer.writeBytes(view), /detached/);
    assert.equal(writer.length, 1);
  }
  assert.deepEqual(writer.finish(), Uint8Array.of(7));
});
