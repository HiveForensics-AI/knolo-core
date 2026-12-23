import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { canonicalCbor, decodeCanonicalCbor, digestDomain } from '../dist/cbor.js';
import {
  decodeVqfQueryIndexPayload,
  encodeVqfQueryIndexPayload,
} from '../dist/compression/vqf1/query_index_codec.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

function makeQueryIndexPayload(withProtoKey = false) {
  const stateRoot = `sha256-${'1'.repeat(64)}`;
  const obj1 = `sha256-${'2'.repeat(64)}`;
  const kindPostings = {};
  Object.defineProperty(kindPostings, withProtoKey ? '__proto__' : 'source', {
    value: [obj1],
    enumerable: true,
    writable: true,
    configurable: true,
  });
  const fieldPostings = {};
  Object.defineProperty(fieldPostings, withProtoKey ? '__proto__' : 'tag:a', {
    value: [obj1],
    enumerable: true,
    writable: true,
    configurable: true,
  });
  const body = {
    fieldPostings,
    kindPostings,
    objectIds: [obj1],
    stateRoot,
    version: 1,
  };
  const indexRoot = digestDomain('query-index', canonicalCbor(body));
  return canonicalCbor({ ...body, indexRoot });
}

test('query-index codec preserves __proto__ posting keys as own data properties across round-trip', () => {
  const logical = makeQueryIndexPayload(true);
  const encoded = encodeVqfQueryIndexPayload(logical);
  assert.equal(encoded.statistics.kindKeyCount, 1);
  assert.equal(encoded.statistics.fieldKeyCount, 1);

  const decoded = decodeVqfQueryIndexPayload(encoded.bytes);
  assert.deepEqual(decoded.logicalPayload, logical);
  const parsed = decodeCanonicalCbor(decoded.logicalPayload);
  assert.equal(
    Object.prototype.hasOwnProperty.call(parsed.kindPostings, '__proto__'),
    true
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(parsed.fieldPostings, '__proto__'),
    true
  );
});

test('query-index codec rejects exotic options/limits, inherited limits, -0 limits, and detached buffers', () => {
  const logical = makeQueryIndexPayload(false);
  const encoded = encodeVqfQueryIndexPayload(logical).bytes;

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
    assert.throws(() => encodeVqfQueryIndexPayload(logical, bad), /plain object/i);
    assert.throws(() => decodeVqfQueryIndexPayload(encoded, bad), /plain object/i);
    assert.throws(() => encodeVqfQueryIndexPayload(logical, { limits: bad }), /plain object/i);
    assert.throws(() => decodeVqfQueryIndexPayload(encoded, { limits: bad }), /plain object/i);
  }

  for (const key of [
    'maxEntries',
    'maxBytes',
    'maxLogicalBytes',
    'maxPhysicalBytes',
    'maxObjects',
    'maxPostings',
    'maxKeys',
    'maxDigests',
    'maxStrings',
  ]) {
    assert.throws(
      () => encodeVqfQueryIndexPayload(logical, { limits: { [key]: -0 } }),
      RangeError
    );
    assert.throws(
      () => decodeVqfQueryIndexPayload(encoded, { limits: { [key]: -0 } }),
      RangeError
    );
  }

  const crossLogical = vm.runInNewContext(
    `new Uint8Array([${Array.from(logical).join(',')}])`
  );
  const crossPhysical = vm.runInNewContext(
    `new Uint8Array([${Array.from(encoded).join(',')}])`
  );
  assert.deepEqual(
    decodeVqfQueryIndexPayload(encodeVqfQueryIndexPayload(crossLogical).bytes).logicalPayload,
    logical
  );
  assert.deepEqual(decodeVqfQueryIndexPayload(crossPhysical).logicalPayload, logical);

  const ab1 = logical.buffer.slice(0);
  const detachedLogical = new Uint8Array(ab1);
  detachArrayBuffer(ab1);
  assert.throws(() => encodeVqfQueryIndexPayload(detachedLogical), /detached/i);

  const ab2 = encoded.buffer.slice(0);
  const detachedPhysical = new Uint8Array(ab2);
  detachArrayBuffer(ab2);
  assert.throws(() => decodeVqfQueryIndexPayload(detachedPhysical), /detached/i);
});
