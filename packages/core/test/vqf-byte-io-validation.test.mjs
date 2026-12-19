import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfByteReader } from '../dist/compression/vqf1/byte_reader.js';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';

test('VqfByteReader rejects non-Uint8Array, spoofed, and detached buffers', () => {
  const fake = Object.create(Uint8Array.prototype);
  const spoofed = {
    length: 0,
    buffer: new ArrayBuffer(4),
    byteOffset: 0,
    byteLength: 4,
  };
  for (const input of [
    null,
    undefined,
    [1, 2],
    'ab',
    new Uint16Array(2),
    fake,
    spoofed,
  ]) {
    assert.throws(() => new VqfByteReader(input), TypeError);
  }
  const buf = new ArrayBuffer(4);
  const view = new Uint8Array(buf);
  if (typeof buf.transfer === 'function') {
    buf.transfer();
    assert.throws(() => new VqfByteReader(view), TypeError);
  }
  // Overridden length getter cannot bypass maxBytes check.
  const bounded = Uint8Array.of(1, 2, 3);
  Object.defineProperty(bounded, 'length', { get: () => 0 });
  assert.throws(() => new VqfByteReader(bounded, 2), /limit/);
});

test('VqfByteWriter.writeBytes rejects non-Uint8Array and detached buffers without mutating output', () => {
  const writer = new VqfByteWriter(16);
  writer.writeByte(0xaa);
  const fake = Object.create(Uint8Array.prototype);
  for (const input of [null, [1, 2, 3], 'ab', new Uint16Array([300]), fake]) {
    assert.throws(() => writer.writeBytes(input), TypeError);
    assert.equal(writer.length, 1);
    assert.deepEqual(writer.finish(), Uint8Array.of(0xaa));
  }
  const buf = new ArrayBuffer(4);
  const view = new Uint8Array(buf);
  if (typeof buf.transfer === 'function') {
    buf.transfer();
    assert.throws(() => writer.writeBytes(view), TypeError);
    assert.equal(writer.length, 1);
  }
});
