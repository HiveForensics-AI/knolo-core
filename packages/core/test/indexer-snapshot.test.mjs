import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex } from '../dist/indexer.js';

test('buildIndex reads block.id and block.text once so getter mutations cannot corrupt postings sentinels or tokenize', () => {
  let idReads = 0;
  let textReads = 0;
  const block = {
    get id() {
      idReads += 1;
      // After initial validation (0), return 0xffffffff which would wrap bid+1 to sentinel 0.
      return idReads === 1 ? 0 : 0xffffffff;
    },
    get text() {
      textReads += 1;
      return textReads === 1 ? 'alpha beta' : null;
    },
  };

  const result = buildIndex([block]);
  assert.equal(idReads, 1);
  assert.equal(textReads, 1);
  assert.deepEqual(result.lexicon, [
    ['alpha', 1],
    ['beta', 2],
  ]);
  // Expected postings: [term1, bid+1=1, pos+1=1, 0, 0, term2, bid+1=1, pos+1=2, 0, 0]
  assert.deepEqual(Array.from(result.postings), [1, 1, 1, 0, 0, 2, 1, 2, 0, 0]);
});
