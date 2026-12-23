import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  readUVarint,
  writeUVarint,
} from '../dist/compression/vqf1/varint.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

test('readUVarint uses intrinsic Uint8Array slots, supports cross-realm views, and rejects detached or spoofed buffers', () => {
  const crossRealm = vm.runInNewContext('new Uint8Array([0xac, 0x02])');
  assert.deepEqual(readUVarint(crossRealm, 0), {
    value: 300n,
    nextOffset: 2,
  });

  // Detached backing buffer must throw TypeError even if length is shadowed on the subclass.
  const ab = new ArrayBuffer(4);
  const view = new Uint8Array(ab);
  view[0] = 0x2a;
  detachArrayBuffer(ab);
  assert.throws(() => readUVarint(view, 0), /detached/i);

  // Shadowed length / byteOffset / indexed getter cannot spoof decoded bytes.
  const backed = new Uint8Array([0xac, 0x02]);
  Object.defineProperty(backed, 'length', { value: 0 });
  Object.defineProperty(backed, 'byteOffset', { value: 99 });
  assert.deepEqual(readUVarint(backed, 0), {
    value: 300n,
    nextOffset: 2,
  });

  // Fake prototype-spoofed objects and non-Uint8Array TypedArrays must be rejected.
  const fake = Object.create(Uint8Array.prototype);
  assert.throws(() => readUVarint(fake, 0), /Uint8Array/);
  assert.throws(() => readUVarint(new Uint16Array([1, 2]), 0), /Uint8Array/);
  assert.throws(() => readUVarint(new DataView(new ArrayBuffer(4)), 0), /Uint8Array/);
});

test('writeUVarint bypasses shadowed push, rejects frozen/sealed/revoked outputs, and rolls back on mid-write failure', () => {
  const shadowed = [0x01];
  shadowed.push = () => {
    throw new Error('shadowed push should not run');
  };
  writeUVarint(300, shadowed);
  assert.deepEqual([...shadowed], [0x01, 0xac, 0x02]);

  assert.throws(() => writeUVarint(300, Object.freeze([0x01])), /writable|extensible/i);
  assert.throws(() => writeUVarint(300, Object.seal([0x01])), /writable|extensible/i);

  const revoked = Proxy.revocable([], {});
  revoked.revoke();
  assert.throws(() => writeUVarint(1, revoked.proxy), /array/i);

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
