import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createGraphLog,
  serializeClaimGraphLog,
  deserializeClaimGraphLog,
} from '../dist/index.js';

test('deserializeClaimGraphLog rejects forged/detached Uint8Array and accepts cross-realm or shadowed views via intrinsic slots', () => {
  const log = createGraphLog();
  const encoded = serializeClaimGraphLog(log);

  const forged = Object.create(Uint8Array.prototype);
  assert.equal(forged instanceof Uint8Array, true);
  assert.throws(
    () => deserializeClaimGraphLog(forged),
    /Invalid ClaimGraphLog payload/
  );

  const detachedBuf = new ArrayBuffer(encoded.byteLength);
  const detachedView = new Uint8Array(detachedBuf);
  detachedView.set(encoded);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  assert.throws(
    () => deserializeClaimGraphLog(detachedView),
    /Invalid ClaimGraphLog payload/
  );

  const crossRealm = vm.runInNewContext('new Uint8Array(src)', {
    src: encoded,
  });
  assert.equal(crossRealm instanceof Uint8Array, false);
  assert.deepEqual(deserializeClaimGraphLog(crossRealm), log);

  const padded = new Uint8Array(encoded.byteLength + 4);
  padded.set(encoded, 2);
  const shadowed = padded.subarray(2, 2 + encoded.byteLength);
  Object.defineProperty(shadowed, 'byteOffset', { get: () => 9999 });
  Object.defineProperty(shadowed, 'byteLength', { get: () => 0 });
  assert.deepEqual(deserializeClaimGraphLog(shadowed), log);
});
