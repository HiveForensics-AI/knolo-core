import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createMemoryLog,
  deserializeMemoryLog,
  serializeMemoryLog,
} from '../dist/index.js';

test('deserializeMemoryLog reads intrinsic Uint8Array slots, enforces fatal UTF-8, and rejects forged/detached/exotic inputs', () => {
  const log = createMemoryLog();
  const encoded = serializeMemoryLog(log);

  const forged = Object.create(Uint8Array.prototype);
  assert.throws(
    () => deserializeMemoryLog(forged),
    /Invalid MemoryLog payload/
  );

  const detachedBuf = new ArrayBuffer(encoded.byteLength);
  const detachedView = new Uint8Array(detachedBuf);
  detachedView.set(encoded);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  assert.throws(
    () => deserializeMemoryLog(detachedView),
    /Invalid MemoryLog payload/
  );

  const invalidUtf8 = Uint8Array.from([
    ...new TextEncoder().encode('{"version":1,"ops":[],"x":"'),
    0xff,
    ...new TextEncoder().encode('"}'),
  ]);
  assert.throws(
    () => deserializeMemoryLog(invalidUtf8),
    /Invalid MemoryLog payload/
  );

  const crossRealm = vm.runInNewContext('new Uint8Array(src)', {
    src: encoded,
  });
  assert.equal(crossRealm instanceof Uint8Array, false);
  assert.deepEqual(deserializeMemoryLog(crossRealm), log);

  const padded = new Uint8Array(encoded.byteLength + 4);
  padded.set(encoded, 2);
  const shadowed = padded.subarray(2, 2 + encoded.byteLength);
  Object.defineProperty(shadowed, 'byteOffset', { get: () => 9999 });
  Object.defineProperty(shadowed, 'byteLength', { get: () => 0 });
  assert.deepEqual(deserializeMemoryLog(shadowed), log);

  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  strippedDate.op = 'forget';
  strippedDate.ts = 1;
  strippedDate.actor = 'alice';
  strippedDate.id = 'm1';
  assert.throws(
    () => serializeMemoryLog({ version: 1, ops: [strippedDate] }),
    /Invalid MemoryOp payload/
  );
});
