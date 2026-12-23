import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { canonicalCbor, digestDomain } from '../dist/cbor.js';
import {
  decodeVqfObjectPayload,
  encodeVqfObjectPayload,
} from '../dist/compression/vqf1/object_codec.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

function makeLogicalObjectPayload() {
  const bytes = new TextEncoder().encode('hello object payload');
  const meta = { title: 'demo' };
  const id = digestDomain(
    'object',
    canonicalCbor({ kind: 'source', bytes, meta })
  );
  return canonicalCbor([{ id, kind: 'source', bytes, meta }]);
}

test('object codec rejects exotic options/limits, inherited limits, non-boolean sourceSpans, and -0 limits', () => {
  const logical = makeLogicalObjectPayload();
  const encoded = encodeVqfObjectPayload(logical).bytes;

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
    Object.create({ limits: { maxObjects: 0 } }),
  ]) {
    assert.throws(() => encodeVqfObjectPayload(logical, bad), /plain object/i);
    assert.throws(() => decodeVqfObjectPayload(encoded, bad), /plain object/i);
    assert.throws(
      () => encodeVqfObjectPayload(logical, { limits: bad }),
      /plain object/i
    );
    assert.throws(
      () => decodeVqfObjectPayload(encoded, { limits: bad }),
      /plain object/i
    );
  }

  for (const badSpan of ['true', 1, null, {}]) {
    assert.throws(
      () => encodeVqfObjectPayload(logical, { sourceSpans: badSpan }),
      /sourceSpans/i
    );
  }

  const nullProto = Object.assign(Object.create(null), { maxObjects: 0 });
  assert.throws(
    () => encodeVqfObjectPayload(logical, { limits: Object.create(nullProto) }),
    /plain object/i
  );
  assert.equal(
    encodeVqfObjectPayload(logical, { limits: Object.create(null) }).statistics
      .objectCount,
    1
  );

  for (const key of [
    'maxEntries',
    'maxBytes',
    'maxLogicalBytes',
    'maxPhysicalBytes',
    'maxObjects',
    'maxDigests',
    'maxStrings',
    'maxBlobs',
  ]) {
    assert.throws(
      () => encodeVqfObjectPayload(logical, { limits: { [key]: -0 } }),
      RangeError
    );
    assert.throws(
      () => decodeVqfObjectPayload(encoded, { limits: { [key]: -0 } }),
      RangeError
    );
  }
});

test('object codec reads intrinsic Uint8Array slots, accepts cross-realm bytes, and rejects detached or spoofed views', () => {
  const logical = makeLogicalObjectPayload();
  const crossLogical = vm.runInNewContext(
    `new Uint8Array([${Array.from(logical).join(',')}])`
  );
  const encoded = encodeVqfObjectPayload(crossLogical);
  const crossPhysical = vm.runInNewContext(
    `new Uint8Array([${Array.from(encoded.bytes).join(',')}])`
  );
  const decoded = decodeVqfObjectPayload(crossPhysical);
  assert.deepEqual(decoded.logicalPayload, logical);

  const shadowed = encoded.bytes.slice();
  Object.defineProperty(shadowed, 'length', { value: 0 });
  assert.deepEqual(decodeVqfObjectPayload(shadowed).logicalPayload, logical);

  const ab1 = logical.buffer.slice(0);
  const detachedLogical = new Uint8Array(ab1);
  detachArrayBuffer(ab1);
  assert.throws(() => encodeVqfObjectPayload(detachedLogical), /detached/i);

  const ab2 = encoded.bytes.buffer.slice(0);
  const detachedPhysical = new Uint8Array(ab2);
  detachArrayBuffer(ab2);
  assert.throws(() => decodeVqfObjectPayload(detachedPhysical), /detached/i);

  assert.throws(() => encodeVqfObjectPayload(new Uint16Array(4)), /bytes/i);
  assert.throws(
    () => decodeVqfObjectPayload(Object.create(Uint8Array.prototype)),
    /bytes/i
  );
});
