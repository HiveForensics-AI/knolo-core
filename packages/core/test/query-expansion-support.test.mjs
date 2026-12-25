import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, mountPack, query } from '../dist/index.js';

const pages = [
  { id: 'window', text: 'The cancel window for an order is one day.' },
  { id: 'chat', text: 'You can ask us in the chat. We answer in the morning.' },
  {
    id: 'invoice',
    text: 'You can find an invoice for each order in the account.',
  },
  { id: 'cancel', text: 'You can cancel an order until it ships.' },
];
const mount = async (docs) => mountPack({ src: await buildPack(docs) });
const sources = (hits) => hits.map((hit) => hit.source);

test('terms that a query adds itself do not outvote the words of the question', async () => {
  const pack = await mount(pages);
  const plain = query(pack, 'cancel order', {
    queryExpansion: { enabled: false },
  });
  assert.deepEqual(sources(plain), ['cancel', 'window', 'invoice']);

  const hits = query(pack, 'cancel order');
  assert.equal(hits[0].source, 'cancel');
  // The added terms still find a page that has no word of the question.
  assert.equal(hits.at(-1).source, 'chat');
  // Together they add at most `weight` (0.35) times the score of one term. The
  // highest one is that of a term in one of the four pages, idf * (k1 + 1).
  const highest = Math.log(1 + (4 - 1 + 0.5) / (1 + 0.5)) * 2.5;
  for (const { source, score } of plain) {
    const added = hits.find((hit) => hit.source === source).score - score;
    assert.ok(added >= 0 && added <= 0.35 * highest, source);
  }
});

test('the weight and the filters of a query hold for the added terms', async () => {
  const pack = await mount(
    pages.map((page) => ({
      ...page,
      namespace: page.id === 'chat' ? 'private' : 'public',
    }))
  );
  const plain = query(pack, 'cancel order', {
    queryExpansion: { enabled: false },
  });
  assert.deepEqual(
    query(pack, 'cancel order', { queryExpansion: { weight: 0 } }),
    plain
  );
  assert.deepEqual(
    sources(query(pack, 'cancel order', { namespace: 'public' })).sort(),
    ['cancel', 'invoice', 'window']
  );
  assert.deepEqual(sources(query(pack, '"cancel an order" order')), ['cancel']);
});
