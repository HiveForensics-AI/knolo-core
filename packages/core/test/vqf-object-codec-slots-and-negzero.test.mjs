import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { canonicalCbor } from '../dist/index.js';
import {
  decodeVqfObjectPayload,
  encodeVqfObjectPayload,
} from '../dist/compression/vqf1/object_codec.js';

test('VQF object codec accepts cross-realm Uint8Array, rejects forged/detached views and -0 limits', () => {
  const logical = canonicalCbor([]);
  const crossLogical = vm.runInNewContext('new Uint8Array(arr)', {
    arr: [...logical],
  });
  const encoded = encodeVqfObjectPayload(crossLogical);
  const crossPhysical = vm.runInNewContext('new Uint8Array(arr)', {
    arr: [...encoded.bytes],
  });
  const decoded = decodeVqfObjectPayload(crossPhysical);
  assert.deepEqual(decoded.logicalPayload, logical);

  const forged = Object.create(Uint8Array.prototype);
  assert.throws(
    () => encodeVqfObjectPayload(forged),
    /Expected VQF logical object bytes/
  );
  assert.throws(
    () => decodeVqfObjectPayload(forged),
    /Expected VQF object body bytes/
  );

  const buf = new ArrayBuffer(4);
  const detached = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  assert.throws(
    () => encodeVqfObjectPayload(detached),
    /Expected VQF logical object bytes/
  );
  assert.throws(
    () => decodeVqfObjectPayload(detached),
    /Expected VQF object body bytes/
  );

  assert.throws(
    () => encodeVqfObjectPayload(logical, { limits: { maxObjects: -0 } }),
    RangeError
  );
});
