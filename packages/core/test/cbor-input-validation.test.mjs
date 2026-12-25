import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  bytesToDigest,
  canonicalCbor,
  decodeCanonicalCbor,
  digestDomain,
} from '../dist/cbor.js';

function makeDetachedUint8Array(bytes) {
  const ab = new Uint8Array(bytes).buffer;
  const view = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  return view;
}

test('digestDomain rejects NUL/blank/non-string domains and non-Uint8Array or detached payloads', () => {
  const ok = new Uint8Array([1, 2, 3]);
  assert.match(digestDomain('test-domain', ok), /^sha256-[0-9a-f]{64}$/);

  for (const badDomain of [
    '',
    '   ',
    'a:v1\0b',
    'bad\uD800domain',
    null,
    undefined,
    123,
  ]) {
    assert.throws(() => digestDomain(badDomain, ok), /digest domain/i);
  }

  for (const badPayload of [
    'abc',
    [1, 2, 3],
    { length: 0 },
    new Uint16Array([1]),
    null,
    undefined,
    Object.create(Uint8Array.prototype),
    makeDetachedUint8Array([1, 2, 3]),
  ]) {
    assert.throws(() => digestDomain('test-domain', badPayload), /Uint8Array/i);
  }

  const crossRealm = vm.runInNewContext('new Uint8Array([1, 2, 3])');
  assert.equal(digestDomain('test-domain', crossRealm), digestDomain('test-domain', ok));
});

test('decodeCanonicalCbor rejects non-Uint8Array and detached inputs while accepting cross-realm Uint8Array', () => {
  for (const bad of [
    [0xf6],
    { length: 1, 0: 0xf6 },
    new Uint16Array([0xf6]),
    new Int32Array([1]),
    null,
    undefined,
    Object.create(Uint8Array.prototype),
    makeDetachedUint8Array([0xf6]),
  ]) {
    assert.throws(() => decodeCanonicalCbor(bad), /Uint8Array/i);
  }

  const crossRealmNull = vm.runInNewContext('new Uint8Array([0xf6])');
  assert.equal(decodeCanonicalCbor(crossRealmNull), null);
});

test('canonicalCbor rejects non-plain objects, detached Uint8Array, and lone surrogates while handling cross-realm Uint8Array and null-prototype records', () => {
  for (const bad of [
    new Date(0),
    new Map([['a', 1]]),
    new Set([1]),
    /abc/,
    new Number(1),
    new Boolean(true),
    new String('ab'),
    Object(1n),
    Object(Symbol('x')),
    new Int8Array([1, 2]),
    Object.create({ inherited: 1 }),
    Object.create(Uint8Array.prototype),
    makeDetachedUint8Array([1, 2]),
  ]) {
    assert.throws(() => canonicalCbor(bad), /Unsupported V5 CBOR|Uint8Array/i);
  }

  assert.throws(
    () => canonicalCbor('\uD800'),
    /lone surrogates/i
  );
  assert.throws(
    () => canonicalCbor({ '\uD800': 1, '\uFFFD': 2 }),
    /lone surrogates/i
  );

  // Cross-realm Uint8Array encodes as CBOR byte string (0x42 0x01 0x02), not a map.
  const crossRealm = vm.runInNewContext('new Uint8Array([1, 2])');
  assert.deepEqual(
    Array.from(canonicalCbor(crossRealm)),
    [0x42, 0x01, 0x02]
  );

  // Null-prototype plain object remains accepted.
  const nullProto = Object.create(null);
  nullProto.k = 'v';
  assert.deepEqual(decodeCanonicalCbor(canonicalCbor(nullProto)), { k: 'v' });
});

test('bytesToDigest accepts cross-realm 32-byte Uint8Array and rejects spoofed or detached inputs', () => {
  const local = new Uint8Array(32).fill(0xab);
  const crossRealm = vm.runInNewContext('new Uint8Array(32).fill(0xab)');
  assert.equal(bytesToDigest(crossRealm), bytesToDigest(local));

  assert.throws(
    () => bytesToDigest(Object.create(Uint8Array.prototype)),
    /32-byte Uint8Array/
  );
  assert.throws(
    () => bytesToDigest(makeDetachedUint8Array(new Uint8Array(32))),
    /32-byte Uint8Array/
  );
});
