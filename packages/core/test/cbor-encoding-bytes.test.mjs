import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  compareUtf8,
  decodeCanonicalCbor,
} from '../dist/cbor.js';

const hex = (bytes) => Buffer.from(bytes).toString('hex');

// Expected bytes follow RFC 8949 and do not come from this encoder.
test('integers use the shortest length at every size boundary', () => {
  const expected = [
    [0, '00'],
    [23, '17'],
    [24, '1818'],
    [255, '18ff'],
    [256, '190100'],
    [65535, '19ffff'],
    [65536, '1a00010000'],
    [2 ** 31, '1a80000000'],
    [2 ** 32 - 1, '1affffffff'],
    [2 ** 32, '1b0000000100000000'],
    [Number.MAX_SAFE_INTEGER, '1b001fffffffffffff'],
    [2n ** 64n - 1n, '1bffffffffffffffff'],
    [-1, '20'],
    [-24, '37'],
    [-25, '3818'],
    [-256, '38ff'],
    [-257, '390100'],
    [-65537, '3a00010000'],
    [-(2 ** 32), '3affffffff'],
    [-(2 ** 32) - 1, '3b0000000100000000'],
    [Number.MIN_SAFE_INTEGER, '3b001ffffffffffffe'],
    [-(2n ** 64n), '3bffffffffffffffff'],
  ];
  for (const [value, bytes] of expected) {
    assert.equal(hex(canonicalCbor(value)), bytes, String(value));
    if (Number.isSafeInteger(Number(value)))
      assert.equal(hex(canonicalCbor(BigInt(value))), bytes, `${value}n`);
  }
  for (const value of [2n ** 64n, -(2n ** 64n) - 1n])
    assert.throws(() => canonicalCbor(value), /exceeds 64-bit range/);
});

test('strings and byte strings keep their bytes at every length', () => {
  for (const length of [0, 1, 23, 24, 255, 256, 257, 65535, 65536, 70000]) {
    for (const unit of ['a', '\u007f', '\u0080', '한', '😀']) {
      const text = unit.repeat(length);
      const utf8 = Buffer.from(text, 'utf8');
      const encoded = Buffer.from(canonicalCbor(text));
      const head = encoded.length - utf8.length;
      assert.ok(encoded.subarray(head).equals(utf8), `${unit} x ${length}`);
      assert.equal(decodeCanonicalCbor(encoded), text);

      const byteString = Buffer.from(canonicalCbor(new Uint8Array(utf8)));
      assert.equal(byteString.length, encoded.length);
      assert.equal(byteString[0], encoded[0] - 0x20);
      assert.ok(byteString.subarray(1).equals(encoded.subarray(1)));
    }
  }
});

test('the result owns exactly the encoded bytes', () => {
  const first = canonicalCbor(['a', 1]);
  const second = canonicalCbor(['b', 2]);
  assert.equal(first.byteOffset, 0);
  assert.equal(first.buffer.byteLength, first.length);
  first.fill(0);
  assert.equal(hex(second), '82616202');
});

test('compareUtf8 orders strings by their UTF-8 bytes', () => {
  const units = [
    '',
    '\0',
    'a',
    'b',
    '\u007f',
    '\u0080',
    '\u07ff',
    '\u0800',
    '한',
    '\ud7ff',
    '\ue000',
    '\ufffd',
    '\uffff',
    '\u{10000}',
    '😀',
    '😁',
    '\u{10ffff}',
    '\ud83d',
    '\ude00',
  ];
  const strings = units.flatMap((a) =>
    units.flatMap((b) => [a + b, `key.${a}${b}`, `${a}${b}.key`])
  );
  const encoded = strings.map((value) => Buffer.from(value, 'utf8'));
  const wrong = [];
  for (let i = 0; i < strings.length; i++) {
    for (let j = 0; j < strings.length; j++) {
      const order = Math.sign(compareUtf8(strings[i], strings[j]));
      if (order !== Buffer.compare(encoded[i], encoded[j]))
        wrong.push([strings[i], strings[j]]);
    }
  }
  assert.deepEqual(wrong, []);
});

test('map keys follow UTF-8 order, not UTF-16 order', () => {
  // U+10000 sorts before U+FFFF in UTF-16 and after it in UTF-8.
  const encoded = canonicalCbor({ '\u{10000}': 1, '\uffff': 2, a: 3 });
  assert.equal(hex(encoded), 'a3616103' + '63efbfbf02' + '64f090808001');
  assert.deepEqual(Object.keys(decodeCanonicalCbor(encoded)), [
    'a',
    '\uffff',
    '\u{10000}',
  ]);
});

// A JavaScript array cannot hold this many entries.
test('byte strings above 128 MiB encode', () => {
  const payload = new Uint8Array(2 ** 27 + 1);
  payload[2 ** 27] = 7;
  const encoded = canonicalCbor(payload);
  assert.equal(encoded.length, payload.length + 5);
  assert.equal(hex(encoded.subarray(0, 6)), '5a0800000100');
  assert.equal(encoded[encoded.length - 1], 7);
});
