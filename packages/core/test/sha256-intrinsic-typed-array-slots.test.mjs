import assert from 'node:assert/strict';
import test from 'node:test';
import { sha256Hex } from '../dist/utils/sha256.js';

const ABC_DIGEST = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

test('sha256Hex hashes the intrinsic typed-array bytes', () => {
  assert.equal(sha256Hex(new Uint8Array([0x61, 0x62, 0x63])), ABC_DIGEST);
});

test('sha256Hex ignores shadowed length, byteLength, byteOffset, and buffer properties', () => {
  const customProto = Object.create(Uint8Array.prototype);
  Object.defineProperties(customProto, {
    length: { get: () => 1 },
    byteLength: { get: () => 1 },
    byteOffset: { get: () => 0 },
    buffer: { get: () => new ArrayBuffer(1) },
  });
  const disguised = new Uint8Array([0x61, 0x62, 0x63]);
  Object.setPrototypeOf(disguised, customProto);
  assert.equal(sha256Hex(disguised), ABC_DIGEST);

  const ownShadowed = new Uint8Array([0x61, 0x62, 0x63]);
  Object.defineProperty(ownShadowed, 'length', { value: 0 });
  assert.equal(sha256Hex(ownShadowed), ABC_DIGEST);
});

test('sha256Hex hashes only the viewed range of a subarray', () => {
  const backing = new Uint8Array([0x00, 0x61, 0x62, 0x63, 0x00]);
  assert.equal(sha256Hex(backing.subarray(1, 4)), ABC_DIGEST);
});

test('sha256Hex fails closed on a Proxy instead of reading trap values', () => {
  const proxied = new Proxy(new Uint8Array([0x61, 0x62, 0x63]), {
    get: () => 0,
  });
  assert.throws(() => sha256Hex(proxied), TypeError);
});
