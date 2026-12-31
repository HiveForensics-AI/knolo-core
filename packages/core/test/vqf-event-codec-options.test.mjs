import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor, digestDomain } from '../dist/index.js';
import {
  decodeVqfEventPayload,
  encodeVqfEventPayload,
} from '../dist/compression/vqf1/event_codec.js';

function makeEventPayload() {
  const identity = {
    version: 1,
    transactionId: 'sha256-' + '1'.repeat(64),
    parents: [],
    actor: 'agent-1',
    actorCounter: 1,
    kind: 'append',
    target: 'sha256-' + '2'.repeat(64),
    payload: 'sha256-' + '3'.repeat(64),
    provenance: { source: 'test' },
  };
  const id = digestDomain('event', canonicalCbor(identity));
  return canonicalCbor([{ id, ...identity }]);
}

test('VQF event codec validates options/limits objects, applies inherited limits, and rejects -0 limits', () => {
  const payload = makeEventPayload();
  const encoded = encodeVqfEventPayload(payload);

  // Non-object options or limits must fail closed.
  for (const bad of [null, [], 'strict', 123]) {
    assert.throws(() => encodeVqfEventPayload(payload, bad), RangeError);
    assert.throws(() => decodeVqfEventPayload(encoded.bytes, bad), RangeError);
    assert.throws(
      () => encodeVqfEventPayload(payload, { limits: bad }),
      RangeError
    );
    assert.throws(
      () => decodeVqfEventPayload(encoded.bytes, { limits: bad }),
      RangeError
    );
  }

  // -0 limits must fail closed on both encode and decode.
  for (const key of [
    'maxLogicalBytes',
    'maxPhysicalBytes',
    'maxEvents',
    'maxParents',
    'maxDigests',
    'maxStrings',
    'maxEntries',
    'maxBytes',
  ]) {
    assert.throws(
      () => encodeVqfEventPayload(payload, { limits: { [key]: -0 } }),
      RangeError,
      `encode should reject -0 for ${key}`
    );
    assert.throws(
      () => decodeVqfEventPayload(encoded.bytes, { limits: { [key]: -0 } }),
      RangeError,
      `decode should reject -0 for ${key}`
    );
  }

  // A limit from a class or a shared base object must never be skipped.
  const inheritedOptions = Object.create({ limits: { maxEvents: 0 } });
  assert.throws(
    () => encodeVqfEventPayload(payload, inheritedOptions),
    RangeError
  );
  assert.throws(
    () => decodeVqfEventPayload(encoded.bytes, inheritedOptions),
    RangeError
  );
  for (const name of [
    'maxEvents',
    'maxEntries',
    'maxBytes',
    'maxLogicalBytes',
    'maxPhysicalBytes',
  ]) {
    const limits = Object.create({ [name]: 0 });
    assert.throws(() => encodeVqfEventPayload(payload, { limits }), RangeError);
    assert.throws(
      () => decodeVqfEventPayload(encoded.bytes, { limits }),
      RangeError
    );
  }

  // Explicit own limit 0 still enforces the cap.
  assert.throws(
    () => encodeVqfEventPayload(payload, { limits: { maxEvents: 0 } }),
    RangeError
  );
});
