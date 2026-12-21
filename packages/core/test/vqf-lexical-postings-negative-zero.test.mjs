import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeLegacyLexicalPostings } from '../dist/compression/vqf1/lexical_postings.js';

const streams = (position) => [
  { termId: 1, documents: [{ blockId: 0, positions: [position] }] },
];

test('legacy lexical postings reject a negative zero position', () => {
  assert.throws(
    () => encodeLegacyLexicalPostings(streams(-0)),
    (error) =>
      error instanceof RangeError &&
      error.message === 'Invalid V4 posting position.'
  );
});

test('legacy lexical postings still accept a real zero position', () => {
  const encoded = encodeLegacyLexicalPostings(streams(0));
  assert.ok(encoded instanceof Uint32Array);
  assert.ok(encoded.length > 0);
});
