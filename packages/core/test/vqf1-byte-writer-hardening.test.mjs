import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { VqfByteWriter } from '../dist/compression/vqf1/byte_writer.js';

test('VqfByteWriter.writeBytes rejects non-Uint8Array, revoked Proxies, spoofed TypedArrays, and other TypedArray views', () => {
  const writer = new VqfByteWriter(16);
  const { proxy: revoked, revoke } = Proxy.revocable(new Uint8Array([1]), {});
  revoke();
  assert.throws(() => writer.writeBytes([1, 2, 3]), /Expected a Uint8Array/);
  assert.throws(() => writer.writeBytes(revoked), /Expected a Uint8Array/);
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

test('VqfByteWriter.writeBytes rejects detached and OOB resizable ArrayBuffers, supports SharedArrayBuffer/cross-realm, ignores subclass spoofing, and rejects -0', () => {
  assert.throws(() => new VqfByteWriter(-0), RangeError);

  const writer = new VqfByteWriter(16);
  assert.throws(() => writer.writeByte(-0), RangeError);
  assert.throws(() => writer.writeUint16LE(-0), RangeError);
  assert.throws(() => writer.writeUint32LE(-0), RangeError);

  const ab = new ArrayBuffer(4);
  const view = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () => writer.writeBytes(view),
    /Detached or invalid Uint8Array/
  );
  assert.equal(writer.length, 0);

  const rab = new ArrayBuffer(16, { maxByteLength: 32 });
  const oobView = new Uint8Array(rab, 8, 4);
  rab.resize(4);
  assert.throws(
    () => writer.writeBytes(oobView),
    /Detached or invalid Uint8Array/
  );
  assert.equal(writer.length, 0);

  class SpoofedUint8Array extends Uint8Array {
    #reads = 0;
    get length() {
      this.#reads += 1;
      return this.#reads === 1 ? 1 : 99;
    }
  }
  const spoofed = new SpoofedUint8Array([0xaa, 0xbb, 0xcc]);
  writer.writeBytes(spoofed);

  const sab = new SharedArrayBuffer(2);
  const sabView = new Uint8Array(sab);
  sabView.set([0x01, 0x02]);
  writer.writeBytes(sabView);

  const crossRealm = vm.runInNewContext('new Uint8Array([0xfe])');
  writer.writeBytes(crossRealm);

  assert.deepEqual(
    Array.from(writer.finish()),
    [0xaa, 0xbb, 0xcc, 0x01, 0x02, 0xfe]
  );
});
