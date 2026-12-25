import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalCbor, decodeCanonicalCbor } from '../dist/cbor.js';

test('decodeCanonicalCbor rejects every overlong integer width boundary inline', () => {
  // Major 0 (uint) overlong forms:
  // ai=24 with 23 (0x17) -> must use direct encoding
  assert.throws(
    () => decodeCanonicalCbor(Uint8Array.from([0x18, 23])),
    /Non-canonical V5 CBOR payload/
  );
  assert.equal(decodeCanonicalCbor(Uint8Array.from([0x18, 24])), 24n);

  // ai=25 with 0x00ff -> must use ai=24
  assert.throws(
    () => decodeCanonicalCbor(Uint8Array.from([0x19, 0x00, 0xff])),
    /Non-canonical V5 CBOR payload/
  );
  assert.equal(decodeCanonicalCbor(Uint8Array.from([0x19, 0x01, 0x00])), 256n);

  // ai=26 with 0x0000ffff -> must use ai=25
  assert.throws(
    () => decodeCanonicalCbor(Uint8Array.from([0x1a, 0x00, 0x00, 0xff, 0xff])),
    /Non-canonical V5 CBOR payload/
  );
  assert.equal(
    decodeCanonicalCbor(Uint8Array.from([0x1a, 0x00, 0x01, 0x00, 0x00])),
    65536n
  );

  // ai=27 with 0x00000000ffffffff -> must use ai=26
  assert.throws(
    () =>
      decodeCanonicalCbor(
        Uint8Array.from([0x1b, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff])
      ),
    /Non-canonical V5 CBOR payload/
  );
  assert.equal(
    decodeCanonicalCbor(
      Uint8Array.from([0x1b, 0, 0, 0, 1, 0, 0, 0, 0])
    ),
    0x100000000n
  );

  // Major 1 (negint) overlong: -1 encoded with ai=24 value 0
  assert.throws(
    () => decodeCanonicalCbor(Uint8Array.from([0x38, 0])),
    /Non-canonical V5 CBOR payload/
  );

  // Major 2 (bytes) overlong length: empty bytes with ai=24 length 0
  assert.throws(
    () => decodeCanonicalCbor(Uint8Array.from([0x58, 0])),
    /Non-canonical V5 CBOR payload/
  );

  // Major 3 (text) overlong length: "a" with ai=24 length 1
  assert.throws(
    () => decodeCanonicalCbor(Uint8Array.from([0x78, 1, 0x61])),
    /Non-canonical V5 CBOR payload/
  );

  // Major 4 (array) overlong length: [] with ai=24 length 0
  assert.throws(
    () => decodeCanonicalCbor(Uint8Array.from([0x98, 0])),
    /Non-canonical V5 CBOR payload/
  );

  // Major 5 (map) overlong length: {} with ai=24 length 0
  assert.throws(
    () => decodeCanonicalCbor(Uint8Array.from([0xb8, 0])),
    /Non-canonical V5 CBOR payload/
  );
});

test('decodeCanonicalCbor rejects unsorted ASCII and multi-byte UTF-8 map keys and duplicate keys', () => {
  // Unsorted ASCII map: { "b": 1, "a": 2 }
  assert.throws(
    () =>
      decodeCanonicalCbor(
        Uint8Array.from([0xa2, 0x61, 0x62, 0x01, 0x61, 0x61, 0x02])
      ),
    /Non-canonical V5 CBOR payload/
  );

  // Duplicate map key: { "a": 1, "a": 2 }
  assert.throws(
    () =>
      decodeCanonicalCbor(
        Uint8Array.from([0xa2, 0x61, 0x61, 0x01, 0x61, 0x61, 0x02])
      ),
    /Duplicate V5 CBOR map key/
  );

  // Duplicate non-adjacent map key: { "a": 1, "b": 2, "a": 3 }
  assert.throws(
    () =>
      decodeCanonicalCbor(
        Uint8Array.from([
          0xa3, 0x61, 0x61, 0x01, 0x61, 0x62, 0x02, 0x61, 0x61, 0x03,
        ])
      ),
    /Duplicate V5 CBOR map key/
  );

  // Multi-byte UTF-8 key order: "é" (0xc3 0xa9) vs "z" (0x7a); "z" < "é" in UTF-8 bytes
  // Out-of-order: { "é": 1, "z": 2 }
  assert.throws(
    () =>
      decodeCanonicalCbor(
        Uint8Array.from([0xa2, 0x62, 0xc3, 0xa9, 0x01, 0x61, 0x7a, 0x02])
      ),
    /Non-canonical V5 CBOR payload/
  );

  // Canonical order: { "z": 2, "é": 1 }
  assert.deepEqual(
    decodeCanonicalCbor(
      Uint8Array.from([0xa2, 0x61, 0x7a, 0x02, 0x62, 0xc3, 0xa9, 0x01])
    ),
    { z: 2n, é: 1n }
  );

  // Non-text map key still throws map key must be text
  assert.throws(
    () => decodeCanonicalCbor(Uint8Array.from([0xa1, 0x01, 0x02])),
    /V5 CBOR map key must be text/
  );

  // Invalid UTF-8 in map key
  assert.throws(
    () => decodeCanonicalCbor(Uint8Array.from([0xa1, 0x61, 0xff, 0x01])),
    /Invalid UTF-8 in V5 CBOR text string/
  );
});

test('decodeCanonicalCbor round-trips complex nested payloads identically', () => {
  const payload = Array.from({ length: 200 }, (_, i) => ({
    id: `sha256-${String(i).padStart(64, '0')}`,
    kind: 'chunk',
    seq: i,
    neg: -i - 1,
    flag: i % 2 === 0,
    empty: null,
    bytes: new Uint8Array([i & 0xff, (i >> 8) & 0xff]),
    meta: {
      path: `docs/section-${i % 10}/page-${i}.md`,
      'é-key': `value-${i}`,
      __proto__: 'safe-own-key',
    },
  }));
  const encoded = canonicalCbor(payload);
  const decoded = decodeCanonicalCbor(encoded);
  assert.deepEqual(canonicalCbor(decoded), encoded);
});
