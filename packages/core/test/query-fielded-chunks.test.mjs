import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  query,
  queryWithPlan,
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

test('V4 source filters keep document IDs distinct in hits and retrieval plans', async () => {
  const pack = await mount([
    { id: 'guide/api.md', text: 'Orbit delivery schedules' },
    { id: 'guide.api.md', text: 'Orbit pickup locations' },
    { id: 'Guide/api.md', text: 'Orbit shipping rates' },
    { text: 'Orbit general information' },
  ]);
  const path = queryWithPlan(pack, 'orbit', { source: 'guide/api.md' });
  const dotted = queryWithPlan(pack, 'orbit', { source: 'guide.api.md' });
  assert.deepEqual(path.hits.map((hit) => hit.source), ['guide/api.md']);
  assert.deepEqual(dotted.hits.map((hit) => hit.source), ['guide.api.md']);
  assert.deepEqual(path.plan.scope.source, ['guide/api.md']);
  assert.notEqual(path.plan.planHash, dotted.plan.planHash);
  assert.deepEqual(query(pack, 'orbit', { source: 'guide_api.md' }), []);

  const source = ['guide.api.md', 'Guide/api.md', 'guide.api.md'];
  const { hits, receipt } = queryWithReceipt(pack, 'ORBIT', { ...options, source });
  assert.deepEqual(hits.map((hit) => hit.source).sort(), ['Guide/api.md', 'guide.api.md']);
  assert.deepEqual(receipt.plan.options.source, ['Guide/api.md', 'guide.api.md']);
  verifyReceipt(receipt, pack);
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
