import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  query,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

const pack = await mountPack({
  src: await buildPack([
    { id: 'gift', text: 'Gift cards are valid for two years.' },
    { id: 'refund', text: 'Refunds of gift cards take 14 days.' },
    {
      id: 'chat',
      text: 'Can you tell us about a problem? Tell me in the chat how you use the app.',
    },
  ]),
});
const sources = (hits) => hits.map((hit) => hit.source);

test('query() ranks by the topic of a question', () => {
  for (const question of [
    'Can you tell me about gift cards?',
    'What are gift cards?',
    'Can I tell how old my gift cards are?',
  ]) {
    assert.equal(query(pack, question)[0].source, 'gift', question);
  }
  assert.deepEqual(
    query(pack, 'Can you tell me about gift cards?'),
    query(pack, 'gift cards')
  );
});

test('without expansion every word of the query counts as written', () => {
  const hits = query(pack, 'Can you tell me about gift cards?', {
    queryExpansion: { enabled: false },
  });
  assert.equal(hits[0].source, 'chat');
});

test('a question without a known topic word is searched as a whole', () => {
  assert.deepEqual(sources(query(pack, 'Can you tell me about parking?')), [
    'chat',
  ]);
});

test('quoted words of a question are still required', () => {
  assert.deepEqual(sources(query(pack, 'What is "gift cards take" about?')), [
    'refund',
  ]);
  assert.deepEqual(sources(query(pack, 'What is "you use" about?')), ['chat']);
  const { hits, receipt } = queryWithReceipt(pack, 'What are gift cards?');
  assert.equal(hits[0].source, 'gift');
  verifyReceipt(receipt, pack);
});

test('a query that is not a string is refused as before', () => {
  for (const value of [undefined, null, 7, {}]) {
    assert.throws(() => query(pack, value), /input must be a string/);
  }
});
