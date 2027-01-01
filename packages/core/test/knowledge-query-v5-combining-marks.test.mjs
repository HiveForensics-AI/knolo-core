import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  parseKnowledgeQueryV5,
  queryKnowledgeImageV5,
} from '../dist/index.js';

function hitCount(text, term) {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode(text), meta: {} },
    ],
  });
  const plan = {
    ...parseKnowledgeQueryV5('FROM chunk'),
    textQuery: {
      mode: 'all',
      rank: 'id',
      terms: [{ text: term, phrase: false }],
    },
  };
  return queryKnowledgeImageV5(image, plan).hits.length;
}

test('textQuery does not end a word before a combining mark', () => {
  assert.equal(hitCount('cafe\u0301 au lait', 'cafe'), 0);
  assert.equal(hitCount('ma\u0301', 'ma'), 0);
  assert.equal(hitCount('की', 'क'), 0);
  assert.equal(hitCount('กิน', 'ก'), 0);
});

test('textQuery does not start a word after a combining mark', () => {
  assert.equal(hitCount('e\u0301tat', 'tat'), 0);
  assert.equal(hitCount('की', 'ी'), 0);
});

test('textQuery still matches whole words that carry combining marks', () => {
  assert.equal(hitCount('cafe\u0301 au lait', 'cafe\u0301'), 1);
  assert.equal(hitCount('की बात', 'की'), 1);
  assert.equal(hitCount('cafe au lait', 'cafe'), 1);
  assert.equal(hitCount('v2 cafe_bar', 'cafe'), 1);
});
