import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { canonicalCbor, digestDomain } from '../dist/cbor.js';
import {
  decodeVqfEventPayload,
  encodeVqfEventPayload,
} from '../dist/compression/vqf1/event_codec.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

function makeLogicalEventPayload() {
  const tx = `sha256-${'1'.repeat(64)}`;
  const target = `sha256-${'2'.repeat(64)}`;
  const payload = `sha256-${'3'.repeat(64)}`;
  const identity = {
    version: 1,
    transactionId: tx,
    parents: [],
    actor: 'agent-a',
    actorCounter: 1,
    kind: 'put',
    target,
    payload,
    provenance: { source: 'test' },
  };
  const id = digestDomain('event', canonicalCbor(identity));
  return canonicalCbor([{ id, ...identity }]);
}

test('event codec rejects exotic options/limits, inherited limits, and -0 limits', () => {
  const logical = makeLogicalEventPayload();
  const encoded = encodeVqfEventPayload(logical).bytes;

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const tagSpoofedError = Object.defineProperty(
    Object.setPrototypeOf(new Error('x'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return arguments;
  })();
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  for (const bad of [
    null,
    [],
    new Date(),
    strippedError,
    tagSpoofedError,
    argsObj,
    revoked.proxy,
    Object.create({ limits: { maxEvents: 0 } }),
  ]) {
    assert.throws(() => encodeVqfEventPayload(logical, bad), /plain object/i);
    assert.throws(() => decodeVqfEventPayload(encoded, bad), /plain object/i);
    assert.throws(
      () => encodeVqfEventPayload(logical, { limits: bad }),
      /plain object/i
    );
    assert.throws(
      () => decodeVqfEventPayload(encoded, { limits: bad }),
      /plain object/i
    );
  }

  // Custom prototype whose parent is null must be rejected; true null-prototype limits remain accepted.
  const nullProto = Object.assign(Object.create(null), { maxEvents: 0 });
  const inheritedLimits = Object.create(nullProto);
  assert.throws(
    () => encodeVqfEventPayload(logical, { limits: inheritedLimits }),
    /plain object/i
  );
  assert.equal(
    encodeVqfEventPayload(logical, { limits: Object.create(null) }).statistics
      .eventCount,
    1
  );

  // Every -0 limit must throw RangeError.
  for (const key of [
    'maxEntries',
    'maxBytes',
    'maxLogicalBytes',
    'maxPhysicalBytes',
    'maxEvents',
    'maxParents',
    'maxDigests',
    'maxStrings',
  ]) {
    assert.throws(
      () => encodeVqfEventPayload(logical, { limits: { [key]: -0 } }),
      RangeError,
      `encode should reject ${key}: -0`
    );
    assert.throws(
      () => decodeVqfEventPayload(encoded, { limits: { [key]: -0 } }),
      RangeError,
      `decode should reject ${key}: -0`
    );
  }
});

test('event codec uses intrinsic Uint8Array slots, accepts cross-realm bytes, and rejects detached or spoofed views', () => {
  const logical = makeLogicalEventPayload();
  const crossLogical = vm.runInNewContext(
    `new Uint8Array([${Array.from(logical).join(',')}])`
  );
  const encoded = encodeVqfEventPayload(crossLogical);
  const crossPhysical = vm.runInNewContext(
    `new Uint8Array([${Array.from(encoded.bytes).join(',')}])`
  );
  const decoded = decodeVqfEventPayload(crossPhysical);
  assert.deepEqual(decoded.logicalPayload, logical);

  // Shadowed .length on Uint8Array must not bypass canonical comparison or decoding.
  const shadowedPhysical = encoded.bytes.slice();
  Object.defineProperty(shadowedPhysical, 'length', { value: 0 });
  assert.deepEqual(
    decodeVqfEventPayload(shadowedPhysical).logicalPayload,
    logical
  );

  // Detached backing buffers must fail cleanly on Node 20 and Node 22.
  const ab1 = logical.buffer.slice(0);
  const detachedLogical = new Uint8Array(ab1);
  detachArrayBuffer(ab1);
  assert.throws(() => encodeVqfEventPayload(detachedLogical), /detached/i);

  const ab2 = encoded.bytes.buffer.slice(0);
  const detachedPhysical = new Uint8Array(ab2);
  detachArrayBuffer(ab2);
  assert.throws(() => decodeVqfEventPayload(detachedPhysical), /detached/i);

  // Non-Uint8Array views must be rejected.
  assert.throws(() => encodeVqfEventPayload(new Uint16Array(4)), /bytes/i);
  assert.throws(
    () => decodeVqfEventPayload(Object.create(Uint8Array.prototype)),
    /bytes/i
  );
});
