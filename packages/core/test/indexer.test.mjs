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

test('buildIndex keeps encounter order across empty blocks and gaps in a term', () => {
  const maxId = 0xfffffffe;
  const { lexicon, postings } = buildIndex([
    { id: maxId, text: 'zinc café zinc' },
    { id: 8, text: '...' },
    { id: 0, text: 'CAFE tin' },
    { id: 4, text: 'zinc tin zinc' },
  ]);
  assert.deepEqual(lexicon, [
    ['zinc', 1],
    ['cafe', 2],
    ['tin', 3],
  ]);
  assert.deepEqual(
    postings,
    new Uint32Array([
      // zinc skips two blocks and reappears twice in the last one.
      1, 0xffffffff, 1, 3, 0, 5, 1, 3, 0, 0,
      // Both spellings share one term, including block zero.
      2, 0xffffffff, 2, 0, 1, 1, 0, 0,
      // tin first appears in block zero.
      3, 1, 2, 0, 5, 2, 0, 0,
    ])
  );
});

test('buildIndex keeps dense postings aligned as term positions rotate', () => {
  const width = 64;
  const terms = Array.from({ length: width }, (_, i) => `term${i}`);
  const blocks = Array.from({ length: 256 }, (_, i) => ({
    id: 1000 - i,
    text: terms
      .slice(i % width)
      .concat(terms.slice(0, i % width))
      .join(' '),
  }));

  const expected = [];
  for (let term = 0; term < width; term++) {
    expected.push(term + 1);
    for (const [i, block] of blocks.entries()) {
      const pos = (term + width - (i % width)) % width;
      expected.push(block.id + 1, pos + 1, 0);
    }
    expected.push(0);
  }
  assert.deepEqual(buildIndex(blocks).postings, new Uint32Array(expected));
});
