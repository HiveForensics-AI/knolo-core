import test from 'node:test';
import assert from 'node:assert/strict';
import { VqfByteReader } from '../dist/compression/vqf1/byte_reader.js';

test('VqfByteReader rejects non-Uint8Array, spoofed TypedArrays, and non-Uint8Array views', () => {
  assert.throws(() => new VqfByteReader([1, 2, 3]), /Expected a Uint8Array/);
  assert.throws(
    () =>
      new VqfByteReader({
        [Symbol.toStringTag]: 'Uint8Array',
        length: 1,
        buffer: new ArrayBuffer(1),
        byteOffset: 0,
        byteLength: 1,
      }),
    /Expected a Uint8Array/
  );
  assert.throws(
    () => new VqfByteReader(new Uint16Array([1, 2])),
    /Expected a Uint8Array/
  );
});

test('VqfByteReader rejects detached ArrayBuffers, isolates Uint8Array subclass overrides, and validates readUVarintNumber maximum', () => {
  if (typeof ArrayBuffer.prototype.transfer === 'function') {
    const ab = new ArrayBuffer(4);
    const view = new Uint8Array(ab);
    ab.transfer();
    assert.throws(
      () => new VqfByteReader(view),
      /Detached or invalid Uint8Array/
    );
  }

  class SpoofedReaderBytes extends Uint8Array {
    get length() {
      return 0;
    }
    subarray() {
      return new Uint8Array([0xff]);
    }
  }
  const spoofed = new SpoofedReaderBytes([0x05, 0x2a]);
  const reader = new VqfByteReader(spoofed, 16);
  assert.equal(reader.remaining, 2);
  assert.throws(
    () => reader.readUVarintNumber(Number.NaN),
    /Invalid VQF varint maximum/
  );
  assert.throws(
    () => reader.readUVarintNumber(-1),
    /Invalid VQF varint maximum/
  );
  assert.equal(reader.offset, 0);
  assert.equal(reader.readUVarintNumber(10), 5);
  assert.deepEqual(Array.from(reader.readBytes(1)), [0x2a]);
  reader.assertFinished();
});
