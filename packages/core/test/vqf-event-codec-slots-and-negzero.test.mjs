import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { canonicalCbor } from '../dist/index.js';
import {
  decodeVqfEventPayload,
  encodeVqfEventPayload,
} from '../dist/compression/vqf1/event_codec.js';

test('VQF event codec accepts cross-realm Uint8Array, rejects forged/detached views and -0 limits', () => {
  const logical = canonicalCbor([]);
  const crossLogical = vm.runInNewContext('new Uint8Array(arr)', {
    arr: [...logical],
  });
  const encoded = encodeVqfEventPayload(crossLogical);
  const crossPhysical = vm.runInNewContext('new Uint8Array(arr)', {
    arr: [...encoded.bytes],
  });
  const decoded = decodeVqfEventPayload(crossPhysical);
  assert.deepEqual(decoded.logicalPayload, logical);

  const forged = Object.create(Uint8Array.prototype);
  assert.throws(
    () => encodeVqfEventPayload(forged),
    /Expected VQF logical event bytes/
  );
  assert.throws(
    () => decodeVqfEventPayload(forged),
    /Expected VQF event body bytes/
  );

  const buf = new ArrayBuffer(4);
  const detached = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  assert.throws(
    () => encodeVqfEventPayload(detached),
    /Expected VQF logical event bytes/
  );
  assert.throws(
    () => decodeVqfEventPayload(detached),
    /Expected VQF event body bytes/
  );

  assert.throws(
    () => encodeVqfEventPayload(logical, { limits: { maxEvents: -0 } }),
    RangeError
  );
});
