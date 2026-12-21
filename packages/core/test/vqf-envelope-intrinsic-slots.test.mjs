import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { canonicalCbor, createKnowledgeImageV5 } from '../dist/index.js';
import {
  VQF_EVENT_CODEC_KIND,
  decodeVqfEnvelope,
  encodeVqfEnvelope,
  isVqfEnvelope,
} from '../dist/compression/vqf1/envelope.js';

test('VQF1 envelope rejects forged/detached Uint8Array, accepts cross-realm bytes, and copies via internal slots', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('vqf envelope slot test'),
        meta: { k: 'v' },
      },
    ],
  });
  const payload = canonicalCbor(image.events);
  const encoded = encodeVqfEnvelope(VQF_EVENT_CODEC_KIND, payload);
  assert.equal(isVqfEnvelope(encoded.bytes), true);

  // Forged Uint8Array prototype must fail closed without throwing in isVqfEnvelope.
  const forged = Object.create(Uint8Array.prototype);
  assert.equal(forged instanceof Uint8Array, true);
  assert.equal(isVqfEnvelope(forged), false);
  assert.throws(
    () => encodeVqfEnvelope(VQF_EVENT_CODEC_KIND, forged),
    /logical payload bytes/i
  );
  assert.throws(
    () => decodeVqfEnvelope(forged, VQF_EVENT_CODEC_KIND),
    /envelope bytes/i
  );

  // Detached Uint8Array must fail closed.
  const ab = encoded.bytes.buffer.slice(0);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.equal(isVqfEnvelope(detached), false);
  assert.throws(
    () => decodeVqfEnvelope(detached, VQF_EVENT_CODEC_KIND),
    /envelope bytes/i
  );

  // Cross-realm Uint8Array works across isVqfEnvelope / encode / decode.
  const crossPayload = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(payload),
  });
  assert.equal(crossPayload instanceof Uint8Array, false);
  const crossEncoded = encodeVqfEnvelope(VQF_EVENT_CODEC_KIND, crossPayload);
  const crossWire = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(crossEncoded.bytes),
  });
  assert.equal(isVqfEnvelope(crossWire), true);
  const decoded = decodeVqfEnvelope(crossWire, VQF_EVENT_CODEC_KIND);
  assert.deepEqual(decoded.logicalPayload, payload);

  // Shadowed buffer/byteLength/subarray/slice on a real Uint8Array must use internal slots.
  const shadowed = new Uint8Array(encoded.bytes);
  let subarrayCalls = 0;
  Object.defineProperty(shadowed, 'subarray', {
    value() {
      subarrayCalls += 1;
      return new Uint8Array(0);
    },
  });
  Object.defineProperty(shadowed, 'byteLength', {
    get() {
      return 0;
    },
  });
  assert.equal(isVqfEnvelope(shadowed), true);
  assert.equal(subarrayCalls, 0);
  assert.deepEqual(
    decodeVqfEnvelope(shadowed, VQF_EVENT_CODEC_KIND).logicalPayload,
    payload
  );
});
