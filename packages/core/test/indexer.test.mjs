import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex } from '../dist/indexer.js';

test('buildIndex encodes multi-block postings with exact sentinel delimiters', () => {
  const { lexicon, postings } = buildIndex([
    { id: 0, text: 'alpha beta alpha' },
    { id: 2, text: 'beta gamma' },
  ]);
  assert.deepEqual(lexicon, [
    ['alpha', 1],
    ['beta', 2],
    ['gamma', 3],
  ]);
  assert.deepEqual(
    Array.from(postings),
    [
      // alpha (tid=1): block 0 -> pos 0, 2
      1, 1, 1, 3, 0, 0,
      // beta (tid=2): block 0 -> pos 1; block 2 -> pos 0
      2, 1, 2, 0, 3, 1, 0, 0,
      // gamma (tid=3): block 2 -> pos 1
      3, 3, 2, 0, 0,
    ]
  );
});

test('buildIndex handles large repeated-term blocks without overflowing the call stack', () => {
  const repeats = 200_000;
  const { lexicon, postings } = buildIndex([
    { id: 0, text: 'alpha '.repeat(repeats) },
  ]);
  assert.deepEqual(lexicon, [['alpha', 1]]);
  // [tid=1, bid+1=1, pos+1=1..repeats, 0 (end-of-block), 0 (end-of-term)]
  assert.equal(postings.length, repeats + 4);
  assert.equal(postings[0], 1);
  assert.equal(postings[1], 1);
  assert.equal(postings[2], 1);
  assert.equal(postings[repeats + 1], repeats);
  assert.equal(postings[repeats + 2], 0);
  assert.equal(postings[repeats + 3], 0);
});
