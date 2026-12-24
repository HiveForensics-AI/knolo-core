import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor, digestDomain } from '../dist/index.js';
import {
  decodeVqfObjectPayload,
  encodeVqfObjectPayload,
} from '../dist/compression/vqf1/object_codec.js';

const encoder = new TextEncoder();

function makeObjectPayload() {
  const sourceBytes = encoder.encode('alpha beta gamma delta '.repeat(8));
  const sourceRecord = {
    kind: 'source',
    bytes: sourceBytes,
    meta: { path: 'docs/guide.md' },
  };
  const sourceId = digestDomain('object', canonicalCbor(sourceRecord));
  const chunkBytes = encoder.encode('alpha beta gamma delta '.repeat(4));
  const chunkRecord = {
    kind: 'chunk',
    bytes: chunkBytes,
    meta: { sourceObject: sourceId },
  };
  const chunkId = digestDomain('object', canonicalCbor(chunkRecord));
  return canonicalCbor([
    { id: sourceId, ...sourceRecord },
    { id: chunkId, ...chunkRecord },
  ]);
}

test('VQF object codec validates options/limits/sourceSpans, ignores inherited fields, and rejects -0 limits', () => {
  const payload = makeObjectPayload();
  const encoded = encodeVqfObjectPayload(payload);
  const encodedSpans = encodeVqfObjectPayload(payload, { sourceSpans: true });
  assert.equal(encoded.bytes[1], 0);
  assert.equal(encodedSpans.bytes[1], 1);
  assert.deepEqual(
    decodeVqfObjectPayload(encodedSpans.bytes).logicalPayload,
    payload
  );

  // Non-object options/limits and non-boolean sourceSpans must fail closed.
  for (const bad of [null, [], 'strict', 123]) {
    assert.throws(() => encodeVqfObjectPayload(payload, bad), RangeError);
    assert.throws(() => decodeVqfObjectPayload(encoded.bytes, bad), RangeError);
    assert.throws(
      () => encodeVqfObjectPayload(payload, { limits: bad }),
      RangeError
    );
    assert.throws(
      () => decodeVqfObjectPayload(encoded.bytes, { limits: bad }),
      RangeError
    );
    assert.throws(
      () => encodeVqfObjectPayload(payload, { sourceSpans: bad }),
      RangeError
    );
  }

  // -0 limits must fail closed on both encode and decode.
  for (const key of [
    'maxLogicalBytes',
    'maxPhysicalBytes',
    'maxObjects',
    'maxDigests',
    'maxStrings',
    'maxBlobs',
    'maxEntries',
    'maxBytes',
  ]) {
    assert.throws(
      () => encodeVqfObjectPayload(payload, { limits: { [key]: -0 } }),
      RangeError,
      `encode should reject -0 for ${key}`
    );
    assert.throws(
      () => decodeVqfObjectPayload(encoded.bytes, { limits: { [key]: -0 } }),
      RangeError,
      `decode should reject -0 for ${key}`
    );
  }

  // Prototype-inherited sourceSpans and limits must be ignored.
  const inheritedOpts = Object.create({
    sourceSpans: true,
    limits: { maxObjects: 0 },
  });
  const encodedInherited = encodeVqfObjectPayload(payload, inheritedOpts);
  assert.equal(encodedInherited.bytes[1], 0);
  assert.deepEqual(encodedInherited.bytes, encoded.bytes);

  const inheritedLimits = Object.create({
    maxObjects: 0,
    maxEntries: 0,
    maxLogicalBytes: 0,
  });
  assert.deepEqual(
    decodeVqfObjectPayload(encoded.bytes, { limits: inheritedLimits })
      .logicalPayload,
    payload
  );

  // Explicit own limit still enforces the cap.
  assert.throws(
    () => encodeVqfObjectPayload(payload, { limits: { maxObjects: 1 } }),
    RangeError
  );
});
