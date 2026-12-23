import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { canonicalCbor, digestDomain } from '../dist/cbor.js';
import {
  decodeVqfEventPayload,
  encodeVqfEventPayload,
} from '../dist/compression/vqf1/event_codec.js';

function makeLogicalEventPayload() {
  const identity = {
    version: 1,
    transactionId: `sha256-${'1'.repeat(64)}`,
    parents: [],
    actor: 'alice',
    actorCounter: 1,
    kind: 'append',
    target: `sha256-${'2'.repeat(64)}`,
    payload: `sha256-${'3'.repeat(64)}`,
    provenance: { source: 'test' },
  };
  const id = digestDomain('event', canonicalCbor(identity));
  return canonicalCbor([{ ...identity, id }]);
}

function stripProto(value, extra) {
  Object.setPrototypeOf(value, Object.prototype);
  if (extra) Object.assign(value, extra);
  return value;
}

test('VQF event codec accepts cross-realm and subarray Uint8Arrays via intrinsic slots and rejects spoofed or detached buffers', () => {
  const logical = makeLogicalEventPayload();
  const crossLogical = vm.runInNewContext('new Uint8Array(src)', {
    src: Array.from(logical),
  });
  assert.equal(crossLogical instanceof Uint8Array, false);

  const encoded = encodeVqfEventPayload(crossLogical);
  const padded = new Uint8Array(encoded.bytes.length + 6);
  padded.set(encoded.bytes, 3);
  const sub = padded.subarray(3, 3 + encoded.bytes.length);
  const crossPhysical = vm.runInNewContext('new Uint8Array(src)', {
    src: Array.from(sub),
  });
  const decoded = decodeVqfEventPayload(crossPhysical);
  assert.deepEqual(decoded.logicalPayload, logical);

  const spoofed = Object.create(Uint8Array.prototype);
  assert.throws(() => encodeVqfEventPayload(spoofed), /Expected VQF logical/);
  assert.throws(() => decodeVqfEventPayload(spoofed), /Expected VQF event/);

  const backing = new ArrayBuffer(logical.length);
  new Uint8Array(backing).set(logical);
  const detached = new Uint8Array(backing);
  structuredClone(backing, { transfer: [backing] });
  assert.throws(() => encodeVqfEventPayload(detached), /Expected VQF logical/);

  const physBacking = new ArrayBuffer(encoded.bytes.length);
  new Uint8Array(physBacking).set(encoded.bytes);
  const detachedPhys = new Uint8Array(physBacking);
  structuredClone(physBacking, { transfer: [physBacking] });
  assert.throws(
    () => decodeVqfEventPayload(detachedPhys),
    /Expected VQF event/
  );
});

test('VQF event codec rejects non-plain, exotic, inherited, and -0 options or limits without instanceof Error', () => {
  const logical = makeLogicalEventPayload();
  const encoded = encodeVqfEventPayload(logical);
  const rejected = Promise.reject(new Error('ignored'));
  rejected.catch(() => {});

  const badRecords = [
    null,
    [],
    new Date(),
    new Map(),
    new Error('boom'),
    vm.runInNewContext('new Error("cross")'),
    rejected,
    stripProto(new Map()),
    stripProto(new Error('stripped')),
    stripProto(vm.runInNewContext('new Error("stripped-cross")')),
    Object.defineProperty({}, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    }),
    Object.create({ maxEvents: 1 }),
  ];

  for (const bad of badRecords) {
    assert.throws(() => encodeVqfEventPayload(logical, bad), TypeError);
    assert.throws(
      () => encodeVqfEventPayload(logical, { limits: bad }),
      TypeError
    );
    assert.throws(() => decodeVqfEventPayload(encoded.bytes, bad), TypeError);
    assert.throws(
      () => decodeVqfEventPayload(encoded.bytes, { limits: bad }),
      TypeError
    );
  }

  assert.throws(
    () => encodeVqfEventPayload(logical, { limits: { maxEvents: -0 } }),
    RangeError
  );
  assert.throws(
    () => decodeVqfEventPayload(encoded.bytes, { limits: { maxParents: -0 } }),
    RangeError
  );
});

function strippedWeak(extra = {}) {
  return [new WeakRef({}), new FinalizationRegistry(() => {})].map((value) =>
    Object.assign(Object.setPrototypeOf(value, Object.prototype), extra)
  );
}

function revokedProxy() {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  return proxy;
}

test('rejects prototype-stripped weak built-ins and revoked proxies', () => {
  for (const bad of [...strippedWeak(), revokedProxy()]) {
    assert.throws(
      () => decodeVqfEventPayload(makeLogicalEventPayload(), bad),
      /options|limits/i
    );
  }
});
