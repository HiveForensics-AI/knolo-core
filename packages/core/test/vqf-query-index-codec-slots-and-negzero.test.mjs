import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  serializeKnowledgeQueryIndexV1,
} from '../dist/index.js';
import {
  decodeVqfQueryIndexPayload,
  encodeVqfQueryIndexPayload,
} from '../dist/compression/vqf1/query_index_codec.js';

test('VQF query-index codec accepts cross-realm Uint8Array, rejects forged/detached views and -0 limits', () => {
  const img = createKnowledgeImageV5({ objects: [] });
  const logical = serializeKnowledgeQueryIndexV1(
    createKnowledgeQueryIndexV5(img)
  );
  const crossLogical = vm.runInNewContext('new Uint8Array(arr)', {
    arr: [...logical],
  });
  const encoded = encodeVqfQueryIndexPayload(crossLogical);
  const crossPhysical = vm.runInNewContext('new Uint8Array(arr)', {
    arr: [...encoded.bytes],
  });
  const decoded = decodeVqfQueryIndexPayload(crossPhysical);
  assert.deepEqual(decoded.logicalPayload, logical);

  const forged = Object.create(Uint8Array.prototype);
  assert.throws(
    () => encodeVqfQueryIndexPayload(forged),
    /Expected VQF logical query-index bytes/
  );
  assert.throws(
    () => decodeVqfQueryIndexPayload(forged),
    /Expected VQF query-index body bytes/
  );

  const buf = new ArrayBuffer(4);
  const detached = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  assert.throws(
    () => encodeVqfQueryIndexPayload(detached),
    /Expected VQF logical query-index bytes/
  );
  assert.throws(
    () => decodeVqfQueryIndexPayload(detached),
    /Expected VQF query-index body bytes/
  );

  assert.throws(
    () => encodeVqfQueryIndexPayload(logical, { limits: { maxObjects: -0 } }),
    RangeError
  );
});
