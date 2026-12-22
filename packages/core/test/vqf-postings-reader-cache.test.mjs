import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createVqfLexicalPostingsReader,
  encodeVqfLexicalIndex,
} from '../dist/compression/vqf1/postings.js';

const streams = [
  { termId: 1, term: 'alpha', documents: [{ blockId: 0, positions: [0, 1] }] },
  { termId: 2, term: 'beta', documents: [{ blockId: 0, positions: [2] }] },
];

function encoded() {
  return encodeVqfLexicalIndex(
    streams.map((stream) => ({
      ...stream,
      documents: stream.documents.map((document) => ({
        blockId: document.blockId,
        positions: [...document.positions],
      })),
    }))
  ).bytes;
}

test('a cached byte array still honours stricter limits', () => {
  const bytes = encoded();
  createVqfLexicalPostingsReader(bytes);
  assert.throws(() =>
    createVqfLexicalPostingsReader(bytes, { limits: { maxTerms: 1 } })
  );
});

test('each reader owns its query statistics', () => {
  const bytes = encoded();
  const first = createVqfLexicalPostingsReader(bytes);
  [...first.read(1)];
  const second = createVqfLexicalPostingsReader(bytes);
  assert.equal(second.stats().postingListsRead, 0);
});

test('mutating a cached byte array is observed', () => {
  const bytes = encoded();
  createVqfLexicalPostingsReader(bytes);
  bytes.fill(0);
  assert.throws(() => createVqfLexicalPostingsReader(bytes));
});

test('a cache hit returns a fresh reader for the same parsed index', () => {
  const bytes = encoded();
  const first = createVqfLexicalPostingsReader(bytes);
  const second = createVqfLexicalPostingsReader(bytes);
  assert.notEqual(first, second);
  assert.deepEqual([...second.termIds()], [...first.termIds()]);
});
