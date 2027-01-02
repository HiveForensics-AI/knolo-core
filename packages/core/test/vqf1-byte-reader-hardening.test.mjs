import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
  VqfByteReader,
  checkBufferLimit,
} from '../dist/compression/vqf1/byte_reader.js';

test('VqfByteReader rejects non-Uint8Array, revoked Proxies, spoofed TypedArrays, and non-Uint8Array views', () => {
  const { proxy: revoked, revoke } = Proxy.revocable(new Uint8Array([1]), {});
  revoke();
  assert.throws(() => new VqfByteReader([1, 2, 3]), /Expected a Uint8Array/);
  assert.throws(() => new VqfByteReader(revoked), /Expected a Uint8Array/);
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

test('VqfByteReader rejects detached/OOB resizable buffers and -0 bounds, supports SharedArrayBuffer/cross-realm, and isolates subclass overrides', () => {
  assert.throws(() => checkBufferLimit(-0), RangeError);
  assert.throws(() => new VqfByteReader(new Uint8Array([1]), -0), RangeError);

  const ab = new ArrayBuffer(4);
  const view = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => new VqfByteReader(view),
    /Detached or invalid Uint8Array/
  );

  const rab = new ArrayBuffer(16, { maxByteLength: 32 });
  const oobView = new Uint8Array(rab, 8, 4);
  rab.resize(4);
  assert.throws(
    () => new VqfByteReader(oobView),
    /Detached or invalid Uint8Array/
  );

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
  assert.throws(
    () => reader.readUVarintNumber(-0),
    /Invalid VQF varint maximum/
  );
  assert.throws(() => reader.readBytes(-0), RangeError);
  assert.equal(reader.offset, 0);
  assert.equal(reader.readUVarintNumber(10), 5);
  assert.deepEqual(Array.from(reader.readBytes(1)), [0x2a]);
  reader.assertFinished();

  const sab = new SharedArrayBuffer(2);
  const sabView = new Uint8Array(sab);
  sabView.set([0x07, 0x11]);
  const sabReader = new VqfByteReader(sabView, 16);
  assert.equal(sabReader.readByte(), 0x07);
  assert.deepEqual(Array.from(sabReader.readBytes(1)), [0x11]);
  sabReader.assertFinished();

  const crossRealm = vm.runInNewContext('new Uint8Array([0x03, 0x22])');
  const crossReader = new VqfByteReader(crossRealm, 16);
  assert.equal(crossReader.readUVarintNumber(10), 3);
  assert.equal(crossReader.readByte(), 0x22);
  crossReader.assertFinished();
});
