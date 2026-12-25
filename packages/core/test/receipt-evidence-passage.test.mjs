import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  queryWithReceipt,
  verifyReceipt,
} from '../dist/index.js';
import {
  askCortex,
  createCortexSession,
  verifyCortexAnswer,
} from '../dist/cortex/index.js';

const policy =
  'How to read this page. It lists every rule.\n\n' +
  'Annual plans can be refunded within 30 days.\n';
const documents = [
  { id: 'policy', text: policy },
  { id: 'start', text: 'How to start. How to stop. How to ask a question.' },
  { id: 'plans', text: 'How annual plans work for a team.' },
];
const question = 'how are annual plans refunded';

async function spansFor(docs, query, options = { topK: 3 }) {
  const pack = await mountPack({ src: await buildPack(docs) });
  const { receipt } = queryWithReceipt(pack, query, options);
  verifyReceipt(receipt, pack);
  return Object.fromEntries(
    receipt.hits.map((hit) => [hit.source, hit.spans[0]])
  );
}

test('a receipt cites the passage that answers, not the first query word', async () => {
  const spans = await spansFor(documents, question);
  assert.equal(spans.policy.text, 'Annual plans can be refunded');
  assert.equal(spans.policy.start, policy.indexOf('Annual'));
  assert.equal(spans.plans.text, 'How annual plans');
  assert.equal(spans.start.text, 'How');
});

test('a query word missing from the block does not cite the whole block', async () => {
  const spans = await spansFor(documents, 'enterprise refunded');
  assert.equal(spans.policy.text, 'refunded');
});

test('a cited word is a whole word in its original spelling', async () => {
  const text = 'The cafeteria opens late. The Cafe\u0301 opens at nine.';
  const { doc } = await spansFor([{ id: 'doc', text }], 'cafe nine');
  assert.equal(doc.text, 'Cafe\u0301 opens at nine');
});

test('a passage is at most 240 characters and the closest words win', async () => {
  const filler = 'filler '.repeat(60);
  const text = `alpha ${filler}beta alpha ${filler}alpha words beta`;
  const { doc } = await spansFor([{ id: 'doc', text }], 'alpha beta');
  assert.equal(doc.text, 'beta alpha');

  const apart = `alpha ${filler}beta`;
  const far = await spansFor([{ id: 'doc', text: apart }], 'alpha beta');
  assert.equal(far.doc.text, 'alpha');
});

test('a long block is cited quickly', async () => {
  const text = 'alpha beta '.repeat(40_000);
  const pack = await mountPack({ src: await buildPack([{ id: 'doc', text }]) });
  const started = performance.now();
  queryWithReceipt(pack, 'alpha beta gamma', { topK: 1 });
  assert.ok(performance.now() - started < 5000);
});

test('Cortex traces keep the receipt hash that earlier releases stored', async () => {
  const image = await buildPack(documents);
  const session = await createCortexSession({ image });
  const trace = await askCortex(session, { question });
  const [round] = trace.rounds;
  assert.equal(round.queryReceipt.kind, 'v4-receipt');
  assert.equal(
    round.queryReceipt.replayHash,
    'sha256-b9bf5b40246d04b7532006393a2835fe34f1fe0a2373b994257af93dc07bc2a0'
  );
  const verified = await verifyCortexAnswer({ image, question, result: trace });
  assert.equal(verified.ok, true);
});
