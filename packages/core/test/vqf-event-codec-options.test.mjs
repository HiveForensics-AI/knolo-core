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

test('VQF event codec validates options/limits objects, ignores inherited limits, and rejects -0 limits', () => {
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

  // Prototype-inherited limits must be ignored so normal round-trip still succeeds.
  const inheritedOptions = Object.create({ limits: { maxEvents: 0 } });
  const encodedWithInheritedOpts = encodeVqfEventPayload(
    payload,
    inheritedOptions
  );
  assert.deepEqual(encodedWithInheritedOpts.bytes, encoded.bytes);

  const inheritedLimits = Object.create({
    maxEvents: 0,
    maxEntries: 0,
    maxLogicalBytes: 0,
  });
  const encodedWithInheritedLimits = encodeVqfEventPayload(payload, {
    limits: inheritedLimits,
  });
  assert.deepEqual(encodedWithInheritedLimits.bytes, encoded.bytes);
  const decoded = decodeVqfEventPayload(encoded.bytes, {
    limits: inheritedLimits,
  });
  assert.deepEqual(decoded.logicalPayload, payload);

  // Explicit own limit 0 still enforces the cap.
  assert.throws(
    () => encodeVqfEventPayload(payload, { limits: { maxEvents: 0 } }),
    RangeError
  );
});
