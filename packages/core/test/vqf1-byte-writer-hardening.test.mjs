import test from 'node:test';
import assert from 'node:assert/strict';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';

test('VqfByteWriter.writeBytes rejects non-Uint8Array, spoofed TypedArrays, and other TypedArray views', () => {
  const writer = new VqfByteWriter(16);
  assert.throws(() => writer.writeBytes([1, 2, 3]), /Expected a Uint8Array/);
  assert.throws(
    () =>
      writer.writeBytes({
        [Symbol.toStringTag]: 'Uint8Array',
        length: 2,
        0: 1,
        1: 2,
      }),
    /Expected a Uint8Array/
  );
  assert.throws(
    () => writer.writeBytes(new Uint16Array([1, 2])),
    /Expected a Uint8Array/
  );
  assert.equal(writer.length, 0);
});

test('VqfByteWriter.writeBytes rejects detached ArrayBuffers and ignores subclass length spoofing', () => {
  const writer = new VqfByteWriter(16);
  if (typeof ArrayBuffer.prototype.transfer === 'function') {
    const ab = new ArrayBuffer(4);
    const view = new Uint8Array(ab);
    ab.transfer();
    assert.throws(
      () => writer.writeBytes(view),
      /Detached or invalid Uint8Array/
    );
    assert.equal(writer.length, 0);
  }

  class SpoofedUint8Array extends Uint8Array {
    #reads = 0;
    get length() {
      this.#reads += 1;
      return this.#reads === 1 ? 1 : 99;
    }
  }
  const spoofed = new SpoofedUint8Array([0xaa, 0xbb, 0xcc]);
  writer.writeBytes(spoofed);
  assert.deepEqual(Array.from(writer.finish()), [0xaa, 0xbb, 0xcc]);
});
