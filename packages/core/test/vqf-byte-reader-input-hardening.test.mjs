import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfByteReader } from '../dist/compression/vqf1/byte_reader.js';

test('VqfByteReader rejects non-Uint8Array inputs and detached buffers', () => {
  for (const bad of [
    null,
    undefined,
    'abc',
    [1, 2, 3],
    { length: 0 },
    new Uint16Array(2),
  ]) {
    assert.throws(() => new VqfByteReader(bad), TypeError, String(bad));
  }

  const ab = new ArrayBuffer(4);
  const view = new Uint8Array(ab);
  if (typeof ab.transfer === 'function') {
    ab.transfer();
    assert.throws(() => new VqfByteReader(view), /detached/);
  }
});
