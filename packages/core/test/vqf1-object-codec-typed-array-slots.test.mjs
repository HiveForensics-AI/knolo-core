import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { canonicalCbor, digestDomain } from '../dist/index.js';
import {
  decodeVqfObjectPayload,
  encodeVqfObjectPayload,
} from '../dist/compression/vqf1/object_codec.js';

function makeLogicalPayload() {
  const bytes = new Uint8Array(0);
  const meta = { tag: 'intrinsic-slot-check' };
  const kind = 'metadata';
  const id = digestDomain('object', canonicalCbor({ kind, bytes, meta }));
  return canonicalCbor([{ id, kind, bytes, meta }]);
}

test('VQF object codec uses intrinsic TypedArray slots and ignores shadowed length/buffer properties', () => {
  const logical = makeLogicalPayload();
  const paddedLogical = new Uint8Array(logical.length + 4);
  paddedLogical.set(logical, 2);
  const subLogical = paddedLogical.subarray(2, 2 + logical.length);

  const customProto = Object.create(Uint8Array.prototype);
  Object.defineProperties(customProto, {
    length: { get: () => 0 },
    byteLength: { get: () => 0 },
    byteOffset: { get: () => 999 },
    buffer: { get: () => new ArrayBuffer(0) },
  });
  Object.setPrototypeOf(subLogical, customProto);

  assert.throws(
    () =>
      encodeVqfObjectPayload(subLogical, {
        limits: { maxLogicalBytes: logical.length - 1 },
      }),
    /limit/
  );

  const encoded = encodeVqfObjectPayload(subLogical);
  assert.equal(encoded.statistics.logicalBytes, logical.length);

  const paddedBody = new Uint8Array(encoded.bytes.length + 4);
  paddedBody.set(encoded.bytes, 2);
  const subBody = paddedBody.subarray(2, 2 + encoded.bytes.length);
  Object.setPrototypeOf(subBody, customProto);

  assert.throws(
    () =>
      decodeVqfObjectPayload(subBody, {
        limits: { maxPhysicalBytes: encoded.bytes.length - 1 },
      }),
    /limit/
  );

  const decoded = decodeVqfObjectPayload(subBody);
  assert.deepEqual(decoded.logicalPayload, logical);
  assert.deepEqual(decoded.statistics, encoded.statistics);
});

test('VQF object codec rejects detached, forged, Proxy, and wrong-typed-array inputs and accepts cross-realm Uint8Array', () => {
  const logical = makeLogicalPayload();
  const encoded = encodeVqfObjectPayload(logical);

  const detachedLogical = logical.slice();
  structuredClone(detachedLogical.buffer, {
    transfer: [detachedLogical.buffer],
  });
  assert.throws(
    () => encodeVqfObjectPayload(detachedLogical),
    /Expected VQF logical object bytes/
  );

  const detachedBody = encoded.bytes.slice();
  structuredClone(detachedBody.buffer, {
    transfer: [detachedBody.buffer],
  });
  assert.throws(
    () => decodeVqfObjectPayload(detachedBody),
    /Expected VQF object body bytes/
  );

  const bareForged = Object.create(Uint8Array.prototype);
  assert.throws(
    () => encodeVqfObjectPayload(bareForged),
    /Expected VQF logical object bytes/
  );
  assert.throws(
    () => decodeVqfObjectPayload(bareForged),
    /Expected VQF object body bytes/
  );

  const forgedLogical = Object.create(Uint8Array.prototype, {
    length: { value: logical.length },
    byteLength: { value: logical.length },
    byteOffset: { value: 0 },
    buffer: { value: logical.buffer },
  });
  assert.throws(
    () => encodeVqfObjectPayload(forgedLogical),
    /Expected VQF logical object bytes/
  );

  const forgedBody = Object.create(Uint8Array.prototype, {
    length: { value: encoded.bytes.length },
    byteLength: { value: encoded.bytes.length },
    byteOffset: { value: 0 },
    buffer: { value: encoded.bytes.buffer },
  });
  assert.throws(
    () => decodeVqfObjectPayload(forgedBody),
    /Expected VQF object body bytes/
  );

  const proxiedLogical = new Proxy(logical, {});
  assert.throws(
    () => encodeVqfObjectPayload(proxiedLogical),
    /Expected VQF logical object bytes/
  );

  const proxiedBody = new Proxy(encoded.bytes, {});
  assert.throws(
    () => decodeVqfObjectPayload(proxiedBody),
    /Expected VQF object body bytes/
  );

  const spoofedU16 = new Uint16Array(logical.buffer.slice(0, 4));
  Object.defineProperty(spoofedU16, Symbol.toStringTag, {
    value: 'Uint8Array',
  });
  assert.throws(
    () => encodeVqfObjectPayload(spoofedU16),
    /Expected VQF logical object bytes/
  );
  assert.throws(
    () => decodeVqfObjectPayload(spoofedU16),
    /Expected VQF object body bytes/
  );

  const crossRealmLogical = vm.runInNewContext('new Uint8Array(src)', {
    src: logical,
  });
  assert.equal(crossRealmLogical instanceof Uint8Array, false);
  const crossEncoded = encodeVqfObjectPayload(crossRealmLogical);
  assert.deepEqual(crossEncoded, encoded);

  const crossRealmBody = vm.runInNewContext('new Uint8Array(src)', {
    src: encoded.bytes,
  });
  assert.equal(crossRealmBody instanceof Uint8Array, false);
  const crossDecoded = decodeVqfObjectPayload(crossRealmBody);
  assert.deepEqual(crossDecoded.logicalPayload, logical);
});
