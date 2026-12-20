import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { toArrayBuffer } from '../dist/pack.runtime.js';

test('toArrayBuffer uses intrinsic buffer/byteOffset/byteLength getters to avoid TOCTOU and shadowed properties', () => {
  const backing = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer;
  const sub = new Uint8Array(backing, 2, 3);
  Object.defineProperty(sub, 'byteOffset', { value: 0 });
  Object.defineProperty(sub, 'byteLength', { value: backing.byteLength });

  const sliced = toArrayBuffer(sub);
  assert.notEqual(sliced, backing);
  assert.deepEqual([...new Uint8Array(sliced)], [3, 4, 5]);

  // Own buffer getter returning a detached buffer after initial reads cannot bypass checks or leak a detached buffer.
  const attached = new Uint8Array([10, 20, 30, 40]).buffer;
  const detached = new ArrayBuffer(4);
  structuredClone(detached, { transfer: [detached] });
  const toctouView = new Uint8Array(attached);
  let bufferReads = 0;
  Object.defineProperty(toctouView, 'buffer', {
    get() {
      bufferReads += 1;
      return bufferReads <= 2 ? attached : detached;
    },
  });
  const stable = toArrayBuffer(toctouView);
  assert.equal(bufferReads, 0);
  assert.deepEqual([...new Uint8Array(stable)], [10, 20, 30, 40]);

  // A detached-backed Uint8Array with a spoofed attached own buffer getter must still fail closed.
  const realDetached = new ArrayBuffer(4);
  const detachedView = new Uint8Array(realDetached);
  structuredClone(realDetached, { transfer: [realDetached] });
  Object.defineProperty(detachedView, 'buffer', {
    get() {
      return attached;
    },
  });
  assert.throws(() => toArrayBuffer(detachedView), TypeError);

  // Cross-realm ArrayBuffer with shadowed byteLength still copies its true bytes.
  const crossRealmAb = vm.runInNewContext(
    'new Uint8Array([11, 22, 33, 44]).buffer'
  );
  Object.defineProperty(crossRealmAb, 'byteLength', { value: 0 });
  assert.deepEqual(
    [...new Uint8Array(toArrayBuffer(crossRealmAb))],
    [11, 22, 33, 44]
  );

  // SharedArrayBuffer with shadowed byteLength still copies its true bytes.
  if (typeof SharedArrayBuffer !== 'undefined') {
    const sab = new SharedArrayBuffer(4);
    new Uint8Array(sab).set([55, 66, 77, 88]);
    Object.defineProperty(sab, 'byteLength', { value: 0 });
    assert.deepEqual([...new Uint8Array(toArrayBuffer(sab))], [55, 66, 77, 88]);
  }
});
