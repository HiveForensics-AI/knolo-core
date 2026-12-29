import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';

test('VqfByteWriter rejects negative zero maxBytes and fixed-width integers', () => {
  assert.throws(() => new VqfByteWriter(-0), RangeError);

  const writer = new VqfByteWriter();
  assert.throws(() => writer.writeByte(-0), RangeError);
  assert.throws(() => writer.writeUint16LE(-0), RangeError);
  assert.throws(() => writer.writeUint32LE(-0), RangeError);
  assert.throws(() => writer.writeUint64LE(-0), RangeError);
  assert.equal(writer.length, 0);

  writer.writeByte(0);
  writer.writeUint16LE(0);
  writer.writeUint32LE(0);
  assert.deepEqual(writer.finish(), new Uint8Array(7));
});

test('VqfByteWriter.writeBytes rejects non-Uint8Array inputs without mutating output', () => {
  const writer = new VqfByteWriter();
  writer.writeBytes(Uint8Array.of(0xaa, 0xbb));

  for (const bad of [
    'abc',
    [1, 2, 3],
    null,
    undefined,
    {},
    new ArrayBuffer(4),
  ]) {
    assert.throws(() => writer.writeBytes(bad), TypeError);
    assert.deepEqual(writer.finish(), Uint8Array.of(0xaa, 0xbb));
  }
});

test('VqfByteWriter.writeBytes enforces maxBytes atomically and supports valid slices', () => {
  const writer = new VqfByteWriter(4);
  writer.writeBytes(Uint8Array.of(1, 2));
  assert.throws(() => writer.writeBytes(Uint8Array.of(3, 4, 5)), RangeError);
  assert.deepEqual(writer.finish(), Uint8Array.of(1, 2));

  const view = Uint8Array.of(9, 3, 4, 8).subarray(1, 3);
  writer.writeBytes(view);
  assert.deepEqual(writer.finish(), Uint8Array.of(1, 2, 3, 4));
});

test('VqfByteWriter.writeBytes rejects spoofed prototypes, ignores overridden length, and supports cross-realm Uint8Array', () => {
  const writer = new VqfByteWriter(4);
  const fake = Object.create(Uint8Array.prototype);
  Object.defineProperty(fake, 'length', { value: 3 });
  assert.throws(() => writer.writeBytes(fake), TypeError);
  assert.equal(writer.length, 0);

  const spoofedLen = Uint8Array.of(0x11, 0x22);
  Object.defineProperty(spoofedLen, 'length', { value: 100 });
  writer.writeBytes(spoofedLen);
  assert.equal(writer.length, 2);
  assert.deepEqual(writer.finish(), Uint8Array.of(0x11, 0x22));

  const realmBytes = vm.runInNewContext('new Uint8Array([0x33, 0x44])');
  writer.writeBytes(realmBytes);
  assert.deepEqual(writer.finish(), Uint8Array.of(0x11, 0x22, 0x33, 0x44));
});
