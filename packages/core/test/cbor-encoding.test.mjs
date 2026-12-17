import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor, decodeCanonicalCbor } from '../dist/index.js';

test('CBOR uses UTF-8 byte order for text keys regardless of length or UTF-16 order', () => {
  const map = { '😀': 4n, '\ue000': 3n, é: 2n, aa: 1n, b: 0n };
  const encoded = canonicalCbor(map);
  assert.equal(
    Buffer.from(encoded).toString('hex'),
    'a56261610161620062c3a90263ee80800364f09f988004'
  );
  assert.deepEqual(decodeCanonicalCbor(encoded), map);
});

test('CBOR byte strings preserve length boundaries, subarray offsets and adjacent values', () => {
  for (const [size, header] of [
    [0, '40'],
    [23, '57'],
    [24, '5818'],
    [63, '583f'],
    [64, '5840'],
    [255, '58ff'],
    [256, '590100'],
    [65535, '59ffff'],
    [65536, '5a00010000'],
    [262144, '5a00040000'],
  ]) {
    const storage = new Uint8Array(size + 4).fill(0xff);
    const bytes = storage.subarray(2, size + 2);
    for (let i = 0; i < size; i++) bytes[i] = i;
    const encoded = canonicalCbor([false, bytes, '茶', 1n << 32n]);
    const expected = Buffer.concat([
      Buffer.from('84f4' + header, 'hex'),
      bytes,
      Buffer.from('63e88cb61b0000000100000000', 'hex'),
    ]);
    storage.fill(0);
    assert.equal(encoded.byteOffset, 0);
    assert.equal(encoded.buffer.byteLength, encoded.byteLength);
    assert.deepEqual(encoded, new Uint8Array(expected));
  }
});

test('CBOR copies a byte view before reading the next array element', () => {
  const bytes = new Uint8Array([1, 2]);
  const values = [bytes, null];
  Object.defineProperty(values, 1, {
    get() {
      bytes[0] = 3;
      return bytes;
    },
  });
  assert.deepEqual(
    canonicalCbor(values),
    Uint8Array.of(0x82, 0x42, 1, 2, 0x42, 3, 2)
  );
});
