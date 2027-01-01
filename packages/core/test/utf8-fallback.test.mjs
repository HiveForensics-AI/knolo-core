import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkKnowledgePublishV5,
  createKnowledgeImageV5,
} from '../dist/index.js';
import { getTextDecoder, getTextEncoder } from '../dist/utils/utf8.js';

// Build the fallback codecs the way a runtime without TextEncoder or
// TextDecoder (older React Native Hermes) does: the native constructor throws.
function fallbackCodecs() {
  const NativeEncoder = globalThis.TextEncoder;
  const NativeDecoder = globalThis.TextDecoder;
  const missing = function () {
    throw new TypeError('not available');
  };
  globalThis.TextEncoder = missing;
  globalThis.TextDecoder = missing;
  try {
    return { encoder: getTextEncoder(), decoder: getTextDecoder() };
  } finally {
    globalThis.TextEncoder = NativeEncoder;
    globalThis.TextDecoder = NativeDecoder;
  }
}

const { encoder, decoder } = fallbackCodecs();
const nativeEncoder = new TextEncoder();
// The fallback keeps a leading byte order mark (as it did before), so it is
// compared with a native decoder that does the same.
const nativeDecoder = new TextDecoder('utf-8', { ignoreBOM: true });

const hex = (bytes) => Buffer.from(bytes).toString('hex');
const units = (text) =>
  Array.from(text, (char) => char.codePointAt(0).toString(16)).join(' ');

function assertSameEncoding(text) {
  const expected = hex(nativeEncoder.encode(text));
  const actual = hex(encoder.encode(text));
  if (actual !== expected) {
    assert.fail(
      'encode ' +
        JSON.stringify(text) +
        ': fallback ' +
        actual +
        ', native ' +
        expected
    );
  }
}

function assertSameDecoding(bytes) {
  const input = Uint8Array.from(bytes);
  const expected = nativeDecoder.decode(input);
  const actual = decoder.decode(input);
  if (actual !== expected) {
    assert.fail(
      'decode ' +
        hex(input) +
        ': fallback [' +
        units(actual) +
        '], native [' +
        units(expected) +
        ']'
    );
  }
}

test('native decoder preserves a leading byte order mark like the fallback', () => {
  const nativeDecoder = getTextDecoder();
  const input = Uint8Array.from([0xef, 0xbb, 0xbf, 0x61]);
  const decoded = nativeDecoder.decode(input);
  assert.equal(decoded, '\uFEFFa');
  assert.deepEqual([...getTextEncoder().encode(decoded)], [...input]);
});

test('the fallback codecs are not the native ones', () => {
  assert.equal(encoder instanceof TextEncoder, false);
  assert.equal(decoder instanceof TextDecoder, false);
});

test('fallback encoder writes U+FFFD for a lone surrogate like TextEncoder', () => {
  // A high surrogate followed by an ordinary character must not swallow it.
  assert.deepEqual([...encoder.encode('\uD800A')], [0xef, 0xbf, 0xbd, 0x41]);
  assert.deepEqual([...encoder.encode('a\uD83D')], [0x61, 0xef, 0xbf, 0xbd]);
  assert.deepEqual([...encoder.encode('\uDC00')], [0xef, 0xbf, 0xbd]);
  for (const text of [
    '\uD800',
    '\uDBFF',
    '\uDC00',
    '\uDFFF',
    '\uDE00\uD83D',
    '\uD83D\uD83D\uDE00',
    '\uD83D\uDE00\uDE00',
    'x\uDC00y',
    '\uD83DA\uDE00',
  ]) {
    assertSameEncoding(text);
  }
});

test('fallback encoder matches TextEncoder for every UTF-16 code unit and boundary pairs', () => {
  for (let unit = 0; unit <= 0xffff; unit++) {
    assertSameEncoding(String.fromCharCode(unit));
  }
  const edges = [0x41, 0xd7ff, 0xd800, 0xdbff, 0xdc00, 0xdfff, 0xe000, 0xfffd];
  for (const first of edges) {
    for (const second of edges) {
      assertSameEncoding(String.fromCharCode(first, second));
    }
  }
  for (const codePoint of [0x10000, 0x1f600, 0xfffff, 0x10ffff]) {
    assertSameEncoding(String.fromCodePoint(codePoint));
  }
});

test('fallback decoder replaces malformed UTF-8 like TextDecoder (BOM kept)', () => {
  // A truncated four-byte sequence must not decode as the complete character.
  assert.equal(decoder.decode(Uint8Array.from([0xf0, 0x9f, 0x98])), '\uFFFD');
  for (const input of [
    'c3',
    'e282',
    'f09f98',
    'f09f9861',
    'c080',
    'c0af',
    'e080af',
    'f08080af',
    'eda080',
    'edbfbf',
    'f4908080',
    'f8888080',
    'fe',
    'ff',
    '80',
    '80bf',
    'e228a1',
    'efbbbfefbbbf',
    'efbbbf61',
    '61efbbbf',
    'efbb',
  ]) {
    assertSameDecoding(Buffer.from(input, 'hex'));
  }
});

test('fallback decoder matches TextDecoder over byte-boundary sweeps', () => {
  for (let a = 0; a <= 0xff; a++) {
    assertSameDecoding([a]);
    for (let b = 0; b <= 0xff; b++) assertSameDecoding([a, b]);
  }
  const edges = [0x00, 0x7f, 0x80, 0x8f, 0x90, 0x9f, 0xa0, 0xbf, 0xc0, 0xff];
  // Every middle and last byte 7F..C0 after every lead C0..FF, then edge bytes.
  for (let lead = 0xc0; lead <= 0xff; lead++) {
    for (let b = 0x7f; b <= 0xc0; b++) {
      for (let c = 0x7f; c <= 0xc0; c++) assertSameDecoding([lead, b, c]);
    }
    for (const b of edges) {
      for (const c of edges) {
        for (const d of edges) assertSameDecoding([lead, b, c, d]);
      }
    }
  }
});

test('fallback decoder matches TextDecoder on seeded random bytes', () => {
  const pool = [
    0x00, 0x41, 0x7f, 0x80, 0x9f, 0xa0, 0xbf, 0xc0, 0xc2, 0xdf, 0xe0, 0xed,
    0xef, 0xbb, 0xf0, 0xf4, 0xf5, 0xff,
  ];
  let seed = 0x2545f491;
  const next = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return seed >>> 8;
  };
  for (let round = 0; round < 20000; round++) {
    const length = next() % 17;
    const bytes = Array.from({ length }, () =>
      next() % 4 === 0 ? next() & 0xff : pool[next() % pool.length]
    );
    assertSameDecoding(bytes);
  }
});

test('fallback codecs round-trip well-formed text', () => {
  for (let codePoint = 0; codePoint <= 0x10ffff; codePoint += 0x3f) {
    if (codePoint >= 0xd800 && codePoint <= 0xdfff) continue;
    const text = 'a' + String.fromCodePoint(codePoint) + 'z';
    assert.equal(decoder.decode(encoder.encode(text)), text);
  }
});

test('the fallback keeps a leading byte order mark, so re-encoding gives the input bytes', () => {
  // main kept the mark and the publish check relies on it: it re-encodes the
  // decoded text and compares it with the bytes. Dropping the mark here made
  // that comparison fail and switched the secret scan off for BOM-prefixed text.
  const input = Uint8Array.from([0xef, 0xbb, 0xbf, 0x61]);
  assert.equal(decoder.decode(input), '\uFEFFa');
  assert.deepEqual([...encoder.encode(decoder.decode(input))], [...input]);
});

test('the publish check scans BOM-prefixed text for secrets without TextDecoder', () => {
  const assignment = ['API_KEY', 'synthetic-fixture-value'].join('=');
  const bytes = Uint8Array.from([
    0xef,
    0xbb,
    0xbf,
    ...nativeEncoder.encode('note\n' + assignment),
  ]);
  const built = createKnowledgeImageV5({
    objects: [{ kind: 'source', bytes, meta: {} }],
  });
  const codes = () =>
    checkKnowledgePublishV5(built.bytes, {
      license: 'Apache-2.0',
    }).findings.map((finding) => finding.code);
  assert.deepEqual(codes(), ['secret']);
  const NativeDecoder = globalThis.TextDecoder;
  globalThis.TextDecoder = undefined;
  try {
    assert.deepEqual(codes(), ['secret']);
  } finally {
    globalThis.TextDecoder = NativeDecoder;
  }
});
