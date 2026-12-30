import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyHardConstraints,
  buildPack,
  mountPack,
  query,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

async function mount(docs, format = 4) {
  const src = await buildPack(docs, { format, graph: { enabled: false } });
  return mountPack({ src });
}

test('quoted and required phrases must all occur in the body, including after expansion', async () => {
  const docs = [
    { id: 'match', text: 'Café, menu. Red red blue. Next stop: waterfront.' },
    { id: 'gap', text: 'Cafe menu. Red and blue. Next stop: waterfront.' },
    {
      id: 'heading',
      heading: 'Next stop',
      text: 'Cafe menu. Red blue. Waterfront.',
    },
    { id: 'order', text: 'Menu cafe. Red blue. Next stop: waterfront.' },
    { id: 'extra', text: 'Waterfront directions.' },
  ];
  for (const format of [3, 4]) {
    const pack = await mount(docs, format);
    for (const enabled of [false, true]) {
      const { hits, receipt } = queryWithReceipt(
        pack,
        '“CAFE menu” "red blue"',
        {
          requirePhrases: ['next STOP'],
          queryExpansion: { enabled },
        }
      );
      assert.deepEqual(
        hits.map((hit) => hit.source),
        ['match']
      );
      verifyReceipt(receipt, pack);
    }
  }
});

test('quotes alone filter gaps and boost the matching block without requirePhrases', async () => {
  const docs = [
    { id: 'match', text: 'Red blue paint.' },
    { id: 'gap', text: 'Red paint blue.' },
  ];
  for (const format of [3, 4]) {
    const pack = await mount(docs, format);
    for (const enabled of [false, true]) {
      const opts = { queryExpansion: { enabled } };
      const plain = query(pack, 'red blue', opts);
      const match = plain.find((hit) => hit.source === 'match');
      const quoted = query(pack, '"red blue"', opts);
      assert.ok(plain.some((hit) => hit.source === 'gap'));
      assert.deepEqual(quoted.map((hit) => hit.source), ['match']);
      assert.ok(match && quoted[0].score > match.score);
    }
  }
});

test('direct phrase constraints normalize raw terms and recheck each call', async () => {
  const pack = await mount([{ id: 'one', text: 'Café menu. Red blue.' }]);
  const candidate = { tf: new Map(), pos: new Map() };
  const candidates = new Map([[0, candidate]]);
  applyHardConstraints(pack, candidates, {
    requiredPhrases: [['CAFÉ,menu'], ['red', 'BLUE']],
  });
  assert.equal(candidates.size, 1);
  assert.equal(candidate.hasPhrase, true);
  applyHardConstraints(pack, candidates, {
    requiredPhrases: [['blue', 'red']],
  });
  assert.equal(candidates.size, 0);

  candidates.set(0, candidate);
  applyHardConstraints(pack, candidates, { requiredPhrases: [[]] });
  assert.equal(candidates.size, 0);
});

test('a constraint pass prepares only the phrases it reaches, once each', async (t) => {
  const pack = await mount([
    { id: 'one', text: 'Red blue one.' },
    { id: 'two', text: 'Red blue two.' },
  ]);
  const candidates = new Map(
    pack.blocks.map((_, id) => [id, { tf: new Map(), pos: new Map() }])
  );
  const requiredPhrases = [['red', 'blue'], ['absent'], ['unreached']];
  for (const terms of requiredPhrases) terms.join = t.mock.fn(terms.join);
  applyHardConstraints(pack, candidates, { requiredPhrases });
  assert.equal(candidates.size, 0);
  const counts = requiredPhrases.map((terms) => terms.join.mock.callCount());
  assert.deepEqual(counts, [1, 1, 0]);
});
