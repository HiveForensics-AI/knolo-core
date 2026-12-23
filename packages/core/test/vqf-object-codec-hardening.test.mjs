import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { canonicalCbor, digestDomain } from '../dist/cbor.js';
import {
  decodeVqfObjectPayload,
  encodeVqfObjectPayload,
} from '../dist/compression/vqf1/object_codec.js';

function makeLogicalObjectPayload() {
  const bytes = new TextEncoder().encode('hello knolo object');
  const record = { kind: 'source', bytes, meta: { name: 'doc.txt' } };
  const id = digestDomain('object', canonicalCbor(record));
  return canonicalCbor([{ id, ...record }]);
}

function stripProto(value, extra) {
  Object.setPrototypeOf(value, Object.prototype);
  if (extra) Object.assign(value, extra);
  return value;
}

test('VQF object codec accepts cross-realm and subarray Uint8Arrays via intrinsic slots and rejects spoofed or detached buffers', () => {
  const logical = makeLogicalObjectPayload();
  const crossLogical = vm.runInNewContext('new Uint8Array(src)', {
    src: Array.from(logical),
  });
  assert.equal(crossLogical instanceof Uint8Array, false);

  const encoded = encodeVqfObjectPayload(crossLogical, { sourceSpans: true });
  const padded = new Uint8Array(encoded.bytes.length + 6);
  padded.set(encoded.bytes, 3);
  const sub = padded.subarray(3, 3 + encoded.bytes.length);
  const crossPhysical = vm.runInNewContext('new Uint8Array(src)', {
    src: Array.from(sub),
  });
  const decoded = decodeVqfObjectPayload(crossPhysical);
  assert.deepEqual(decoded.logicalPayload, logical);

  const spoofed = Object.create(Uint8Array.prototype);
  assert.throws(() => encodeVqfObjectPayload(spoofed), /Expected VQF logical/);
  assert.throws(() => decodeVqfObjectPayload(spoofed), /Expected VQF object/);

  const backing = new ArrayBuffer(logical.length);
  new Uint8Array(backing).set(logical);
  const detached = new Uint8Array(backing);
  structuredClone(backing, { transfer: [backing] });
  assert.throws(() => encodeVqfObjectPayload(detached), /Expected VQF logical/);

  const physBacking = new ArrayBuffer(encoded.bytes.length);
  new Uint8Array(physBacking).set(encoded.bytes);
  const detachedPhys = new Uint8Array(physBacking);
  structuredClone(physBacking, { transfer: [physBacking] });
  assert.throws(
    () => decodeVqfObjectPayload(detachedPhys),
    /Expected VQF object/
  );
});

test('VQF object codec rejects non-plain, exotic, inherited, non-boolean sourceSpans, and -0 limits without instanceof Error', () => {
  const logical = makeLogicalObjectPayload();
  const encoded = encodeVqfObjectPayload(logical);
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
    Object.create({ sourceSpans: true }),
  ];

  for (const bad of badRecords) {
    assert.throws(() => encodeVqfObjectPayload(logical, bad), TypeError);
    assert.throws(
      () => encodeVqfObjectPayload(logical, { limits: bad }),
      TypeError
    );
    assert.throws(() => decodeVqfObjectPayload(encoded.bytes, bad), TypeError);
    assert.throws(
      () => decodeVqfObjectPayload(encoded.bytes, { limits: bad }),
      TypeError
    );
  }

  assert.throws(
    () => encodeVqfObjectPayload(logical, { sourceSpans: 'yes' }),
    TypeError
  );
  assert.throws(
    () => encodeVqfObjectPayload(logical, { limits: { maxObjects: -0 } }),
    RangeError
  );
  assert.throws(
    () => decodeVqfObjectPayload(encoded.bytes, { limits: { maxBlobs: -0 } }),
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
      () => decodeVqfObjectPayload(makeLogicalObjectPayload(), bad),
      /options|limits/i
    );
  }
});
