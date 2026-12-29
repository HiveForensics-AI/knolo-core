import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  query,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';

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

test('partial matches cannot earn a tighter span than adjacent query terms', async () => {
  const pack = await mount([
    { id: 'policy', text: 'Password policy' },
    { id: 'guide', text: 'Password reset instructions for new team members.' },
    { id: 'device', text: 'Reset device' },
    { id: 'timer', text: 'Reset timer' },
  ]);
  const { hits, receipt } = queryWithReceipt(pack, 'password reset', {
    ...options,
    topK: 1,
    minScore: 1.05,
  });
  assert.deepEqual(hits.map((hit) => hit.source), ['guide']);
  verifyReceipt(receipt, pack);
  const policy = (q) => query(pack, q, { ...options, source: 'policy' })[0];
  assert.equal(policy('password reset').score, policy('password unknown').score);
  assert.equal(policy('password password').score, policy('password').score);

  // Expand from the top document. The partial match has no expansion terms.
  const expanded = query(pack, 'password reset', {
    queryExpansion: { enabled: true, docs: 1, terms: 1 },
  });
  assert.equal(expanded[0].source, 'guide');
  assert.ok(expanded[0].score > hits[0].score);
  assert.equal(
    expanded.find((hit) => hit.source === 'policy').score,
    policy('password reset').score
  );
});

test('V3 proximity requires positions for every distinct query term', async () => {
  const pack = await mount([{ text: 'alpha beta' }], 3);
  const score = (q) => query(pack, q, options)[0].score;
  const partial = score('alpha beta missing');
  assert.equal(score('alpha beta'), partial * 1.075);
  assert.equal(score('alpha beta alpha'), score('alpha beta'));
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
