import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { sha256Hex } from '../dist/utils/sha256.js';

test('sha256Hex rejects non-Uint8Array inputs instead of silently hashing zeroed bytes', () => {
  for (const invalid of [
    'abc',
    '',
    null,
    undefined,
    123,
    [97, 98, 99],
    new ArrayBuffer(3),
    new Int8Array([97, 98, 99]),
    new Uint8ClampedArray([97, 98, 99]),
    new DataView(new ArrayBuffer(3)),
    {},
  ]) {
    assert.throws(() => sha256Hex(invalid), TypeError);
  }
});

test('sha256Hex matches standard NIST vectors across block boundaries and subarray views', () => {
  const enc = new TextEncoder();
  assert.equal(
    sha256Hex(new Uint8Array(0)),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
  assert.equal(
    sha256Hex(enc.encode('abc')),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  assert.equal(
    sha256Hex(enc.encode('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  );
  // Non-zero byteOffset subarray view hashes only the slice bytes.
  const padded = enc.encode('XXabcYY');
  const slice = padded.subarray(2, 5);
  assert.equal(
    sha256Hex(slice),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  // Cross-realm Uint8Array and Node Buffer remain accepted.
  const crossRealm = vm.runInNewContext('new Uint8Array([97, 98, 99])');
  assert.equal(
    sha256Hex(crossRealm),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  assert.equal(
    sha256Hex(Buffer.from('abc')),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
});
