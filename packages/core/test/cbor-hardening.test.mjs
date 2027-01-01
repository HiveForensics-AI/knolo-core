import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bytesToDigest,
  canonicalCbor,
  decodeCanonicalCbor,
  digestBytes,
} from '../dist/cbor.js';

test('digestBytes rejects malformed hex that parseInt previously accepted, and bytesToDigest enforces 32-byte Uint8Array', () => {
  const valid = `sha256-${'ab'.repeat(32)}`;
  const raw = digestBytes(valid);
  assert.equal(raw.length, 32);
  assert.equal(bytesToDigest(raw), valid);

  // parseInt('az', 16) === 10, parseInt(' 1', 16) === 1, parseInt('0x', 16) === 0
  for (const bad of [
    `sha256-${'az'.repeat(32)}`,
    `sha256-${' 1'.repeat(32)}`,
    `sha256-${'0x'.repeat(32)}`,
    `sha256-${'AB'.repeat(32)}`,
    null,
  ]) {
    assert.throws(() => digestBytes(bad), /Invalid digest/);
  }

  assert.throws(() => bytesToDigest(new Uint8Array(16)), /32-byte Uint8Array/);
  assert.throws(() => bytesToDigest('not-bytes'), /32-byte Uint8Array/);
});

test('decodeCanonicalCbor round-trips leading U+FEFF strings and rejects invalid UTF-8 fatally', () => {
  const withBom = '\uFEFFhello';
  const encoded = canonicalCbor(withBom);
  assert.equal(decodeCanonicalCbor(encoded), withBom);

  // CBOR major type 3, length 1, byte 0xff (invalid UTF-8)
  const badUtf8Cbor = Uint8Array.from([0x61, 0xff]);
  assert.throws(() => decodeCanonicalCbor(badUtf8Cbor), /Invalid UTF-8/);
});

test('canonicalCbor rejects sparse arrays and unsupported values cleanly', () => {
  const sparse = [];
  sparse.length = 1;
  assert.throws(() => canonicalCbor(sparse), /Sparse arrays/);
  assert.throws(() => canonicalCbor(undefined), /Unsupported V5 CBOR/);
});
