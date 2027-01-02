import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeFrontCodedPage,
  encodeFrontCodedPage,
} from '../dist/compression/vqf1/lexicon.js';

test('decodeFrontCodedPage rejects front-coded pages whose cumulative decoded bytes exceed maxBytes', () => {
  const sharedPrefix = 'a'.repeat(4096);
  const terms = [];
  for (let i = 0; i < 64; i += 1) {
    terms.push(`${sharedPrefix}${String(i).padStart(4, '0')}`);
  }

  // Compressed page is ~4.5 KiB (one 4100-byte first term + 63 tiny suffixes),
  // while cumulative decoded bytes are 64 * 4100 = 262,400 bytes (~58x amplification).
  const encoded = encodeFrontCodedPage(terms, 64 * 1024);
  const maxBytes = 16 * 1024;
  assert.ok(
    encoded.length < maxBytes,
    `expected compressed page (${encoded.length}) < maxBytes (${maxBytes})`
  );

  assert.throws(
    () => decodeFrontCodedPage(encoded, { pageSize: 64, maxBytes }),
    (error) =>
      error instanceof RangeError &&
      /decoded page exceeds the byte limit/i.test(error.message)
  );
});

test('decodeFrontCodedPage decodes valid front-coded pages within the decoded byte limit', () => {
  const sharedPrefix = 'k'.repeat(256);
  const terms = [];
  for (let i = 0; i < 16; i += 1) {
    terms.push(`${sharedPrefix}${String(i).padStart(2, '0')}`);
  }
  const exactDecodedBytes = terms.reduce(
    (sum, term) => sum + new TextEncoder().encode(term).length,
    0
  );

  const encoded = encodeFrontCodedPage(terms, exactDecodedBytes);
  assert.deepEqual(
    decodeFrontCodedPage(encoded, {
      pageSize: 16,
      maxBytes: exactDecodedBytes,
    }),
    terms
  );

  assert.throws(
    () =>
      decodeFrontCodedPage(encoded, {
        pageSize: 16,
        maxBytes: exactDecodedBytes - 1,
      }),
    RangeError
  );
});
