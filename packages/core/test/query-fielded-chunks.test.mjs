import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  query,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';
import { attachVqfLexicalIndex } from '../dist/compression/vqf1/postings.js';

const options = { queryExpansion: { enabled: false } };

async function mount(docs, format = 4) {
  const src = await buildPack(docs, { format, graph: { enabled: false } });
  return mountPack({ src });
}

test('V4 counts distinct normalized field terms even outside the body lexicon', async () => {
  const pack = await mount([
    { id: 'guide', namespace: 'help', heading: 'Café CAFE 배송', text: 'Order details' },
    { id: 'menu', namespace: 'shop', heading: 'Cafe', text: 'Daily specials' },
  ]);
  assert.equal(pack.lexicon.has('cafe'), false);
  const scoped = { ...options, namespace: 'help' };
  const { hits, receipt } = queryWithReceipt(pack, 'CAFE café missing', scoped);
  assert.deepEqual(hits.map((hit) => hit.source), ['guide']);
  // One of two unique terms matched only in the heading.
  assert.equal(hits[0].score, 0.1);
  verifyReceipt(receipt, pack);
  assert.equal(query(pack, '배송', options)[0].score, 0.2);
  assert.deepEqual(query(pack, '"café"', scoped), []);
});

test('V4 keeps body frequency and proximity when headings repeat body terms', async () => {
  const docs = [
    { id: 'guide', heading: 'beta alpha alpha', text: 'alpha one two three beta' },
  ];
  const legacy = await mount(docs, 3);
  const fielded = await mount(docs);
  const [body] = query(legacy, 'alpha beta', options);
  const [hit] = query(fielded, 'alpha beta', options);
  // Both terms have body postings. Only the full field coverage bonus is new.
  assert.equal(hit.score, body.score * 1.2 + 0.2);
});

test('V4 uses all field positions for terms indexed in another block', async () => {
  const pack = await mount([
    { id: 'vocabulary', text: 'alpha beta' },
    { id: 'far', heading: 'alpha one two beta', text: 'Travel guide' },
    { id: 'adjacent', heading: 'alpha beta', text: 'Travel guide' },
    { id: 'near', heading: 'alpha one two beta alpha', text: 'Travel guide' },
    { id: 'repeat', heading: 'alpha beta one two alpha', text: 'Travel guide' },
  ]);
  const score = (source) => query(pack, 'beta alpha', { ...options, source })[0].score;
  // The last alpha in "near" is the closest one to beta. Both repeated
  // headings have the same frequency and minimum span.
  assert.equal(score('near'), score('repeat'));
  assert.ok(score('near') > score('adjacent'));
  assert.ok(score('adjacent') > score('far'));
});

test('V4 measures distance across the heading and body in one token sequence', async () => {
  const pack = await mount([
    // Give "reset" a term id without putting it in either manual's body.
    { id: 'glossary', text: 'reset' },
    {
      id: 'far',
      namespace: 'manual',
      heading: 'Reset after maintenance',
      text: 'Switch voltage depends on the selected input.',
    },
    {
      id: 'near',
      namespace: 'manual',
      heading: 'Press the reset',
      text: 'Switch once to clear the pending alarm.',
    },
  ]);
  const scoped = { ...options, namespace: 'manual', topK: 1 };
  for (const index of [pack, attachVqfLexicalIndex(pack)]) {
    for (const text of ['reset switch', 'switch reset']) {
      const { hits, receipt } = queryWithReceipt(index, text, scoped);
      // Same frequencies, lengths and heading coverage. The spans are 3 and 1.
      assert.deepEqual(hits.map((hit) => hit.source), ['near']);
      verifyReceipt(receipt, index);
    }
    // A proximity boost must not turn a heading into a body phrase.
    assert.deepEqual(query(index, '"reset switch"', scoped), []);
  }
});

test('V4 heading prefixes leave a mixed span unchanged', async () => {
  const pack = await mount([
    { id: 'glossary', text: 'reset' },
    { id: 'short', heading: 'Reset', text: 'Switch once' },
    { id: 'long', heading: 'Menu: édition 2 / Reset', text: 'Switch once' },
  ]);
  const score = (source) => query(pack, 'reset switch', { ...options, source })[0].score;
  assert.equal(score('long'), score('short'));
});
