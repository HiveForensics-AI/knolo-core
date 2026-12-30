import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  asU64,
  readUVarint,
  u64ToNumber,
  writeUVarint,
} from '../dist/compression/vqf1/varint.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

test('readUVarint uses intrinsic Uint8Array slots, supports cross-realm views, and rejects detached, OOB resizable, or spoofed buffers', () => {
  const crossRealm = vm.runInNewContext('new Uint8Array([0xac, 0x02])');
  assert.deepEqual(readUVarint(crossRealm, 0), {
    value: 300n,
    nextOffset: 2,
  });

  // SharedArrayBuffer-backed Uint8Array must be accepted cleanly.
  const sab = new SharedArrayBuffer(2);
  const sabView = new Uint8Array(sab);
  sabView.set([0xac, 0x02]);
  assert.deepEqual(readUVarint(sabView, 0), {
    value: 300n,
    nextOffset: 2,
  });

  // -0 must be rejected everywhere unsigned safe integers are expected.
  assert.throws(() => asU64(-0), RangeError);
  assert.throws(() => readUVarint(sabView, -0), RangeError);
  assert.throws(() => u64ToNumber(0n, -0), RangeError);

  // Detached backing buffer must throw TypeError even if length is shadowed on the subclass.
  const ab = new ArrayBuffer(4);
  const view = new Uint8Array(ab);
  view[0] = 0x2a;
  detachArrayBuffer(ab);
  assert.throws(() => readUVarint(view, 0), /detached/i);

  // Shrunk out-of-bounds resizable ArrayBuffer view must throw TypeError (O(1) copyWithin guard).
  const rab = new ArrayBuffer(16, { maxByteLength: 32 });
  const oobView = new Uint8Array(rab, 8, 4);
  oobView[0] = 0x2a;
  rab.resize(4);
  assert.throws(() => readUVarint(oobView, 0), TypeError);

  // Shadowed length / byteOffset / indexed getter cannot spoof decoded bytes.
  const backed = new Uint8Array([0xac, 0x02]);
  Object.defineProperty(backed, 'length', { value: 0 });
  Object.defineProperty(backed, 'byteOffset', { value: 99 });
  assert.deepEqual(readUVarint(backed, 0), {
    value: 300n,
    nextOffset: 2,
  });

  // Fake prototype-spoofed objects, revoked Proxies, and non-Uint8Array TypedArrays must be rejected.
  const fake = Object.create(Uint8Array.prototype);
  const { proxy: revokedBuf, revoke: revokeBuf } = Proxy.revocable(
    new Uint8Array([1]),
    {}
  );
  revokeBuf();
  assert.throws(() => readUVarint(fake, 0), /Uint8Array/);
  assert.throws(() => readUVarint(revokedBuf, 0), /Uint8Array/);
  assert.throws(() => readUVarint(new Uint16Array([1, 2]), 0), /Uint8Array/);
  assert.throws(
    () => readUVarint(new DataView(new ArrayBuffer(4)), 0),
    /Uint8Array/
  );
});

test('writeUVarint bypasses shadowed push, rejects frozen/sealed/revoked/throwing-trap outputs, and rolls back on mid-write failure', () => {
  const shadowed = [0x01];
  shadowed.push = () => {
    throw new Error('shadowed push should not run');
  };
  writeUVarint(300, shadowed);
  assert.deepEqual([...shadowed], [0x01, 0xac, 0x02]);

  assert.throws(
    () => writeUVarint(300, Object.freeze([0x01])),
    /writable|extensible/i
  );
  assert.throws(
    () => writeUVarint(300, Object.seal([0x01])),
    /writable|extensible/i
  );

  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  assert.throws(() => writeUVarint(1, revoked.proxy), /array/i);

  const throwingMetaProxy = new Proxy([], {
    isExtensible() {
      throw new Error('trap boom');
    },
  });
  assert.throws(
    () => writeUVarint(1, throwingMetaProxy),
    /writable|extensible/i
  );

  // Mid-write failure on byte 2 must roll back byte 1 so output stays intact.
  const target = [0x7f];
  const failingProxy = new Proxy(target, {
    set(obj, prop, val, receiver) {
      if (prop === '2') {
        throw new Error('boom on second byte');
      }
      return Reflect.set(obj, prop, val, receiver);
    },
  });
  assert.throws(() => writeUVarint(300, failingProxy), /boom on second byte/);
  assert.deepEqual(target, [0x7f]);
});
