import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
} from '../dist/cbor.js';

test('canonicalCbor rejects prototype-stripped exotic built-ins while accepting cross-realm plain objects', () => {
  const strippedError = Object.assign(new Error('x'), { a: 1 });
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), { a: 1 });
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  const argsObj = Object.assign((function () { return arguments; })(), { a: 1 });
  const strippedDate = Object.assign(new Date(0), { a: 1 });
  Object.setPrototypeOf(strippedDate, null);
  const strippedMap = Object.assign(new Map(), { a: 1 });
  Object.setPrototypeOf(strippedMap, null);
  const strippedWeakRef = Object.assign(new WeakRef({}), { a: 1 });
  Object.setPrototypeOf(strippedWeakRef, null);
  const { proxy: revokedProxy, revoke } = Proxy.revocable({ a: 1 }, {});
  revoke();

  for (const exotic of [
    strippedError,
    tagSpoofedError,
    argsObj,
    strippedDate,
    strippedMap,
    strippedWeakRef,
    revokedProxy,
  ]) {
    assert.throws(() => canonicalCbor(exotic), /Unsupported V5 CBOR/i);
  }

  // Cross-realm plain object accepted
  const crossObj = vm.runInNewContext('({ b: 2, a: 1 })');
  assert.deepEqual(decodeCanonicalCbor(canonicalCbor(crossObj)), { a: 1n, b: 2n });
});

test('canonicalCbor rejects negative zero, circular references, mutating arrays, and zero-length detached buffers', () => {
  assert.throws(() => canonicalCbor(-0), /safe integers/i);
  assert.throws(() => canonicalCbor({ z: -0 }), /safe integers/i);

  const cyclicObj = {};
  cyclicObj.self = cyclicObj;
  assert.throws(() => canonicalCbor(cyclicObj), /Circular references/i);

  const cyclicArr = [];
  cyclicArr.push(cyclicArr);
  assert.throws(() => canonicalCbor(cyclicArr), /Circular references/i);

  // Mid-encoding array length mutation prevented from emitting mismatched CBOR header
  const mutArr = [1, 2];
  Object.defineProperty(mutArr, 0, {
    enumerable: true,
    get() {
      mutArr.length = 1;
      return 1;
    },
  });
  assert.throws(() => canonicalCbor(mutArr), /mutated/i);

  // Zero-length detached ArrayBuffer rejected cleanly (Node 20 & 22 safe)
  const zeroAb = new ArrayBuffer(0);
  const detachedZero = new Uint8Array(zeroAb);
  structuredClone(zeroAb, { transfer: [zeroAb] });
  assert.throws(() => canonicalCbor(detachedZero), /non-detached Uint8Array/i);
  assert.throws(() => digestDomain('d', detachedZero), /non-detached Uint8Array/i);
  assert.throws(() => decodeCanonicalCbor(detachedZero), /non-detached Uint8Array/i);
});
