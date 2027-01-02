import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, mountPack, query } from '../dist/index.js';

const docs = [
  {
    id: 'glossary',
    text: 'Account is ledger record of customer money.',
  },
  {
    id: 'close',
    heading: 'Close an account',
    text: 'To close an account, send us the signed form.',
  },
  {
    id: 'audit',
    namespace: 'finance',
    text: 'The ledger keeps one record of customer money for each year of the audit.',
  },
  { id: 'hours', text: 'The office opens at nine.' },
  { id: 'travel', text: 'Book a train for each trip.' },
];
const pack = await mountPack({ src: await buildPack(docs) });
const search = (question, options) =>
  query(pack, question, {
    queryExpansion: { enabled: false },
    ...options,
  }).map((hit) => hit.source);

test('claim graph terms do not push the answer below other hits', () => {
  // The graph adds "ledger", "record", "customer" and "money".
  assert.deepEqual(search('close account'), ['close', 'glossary']);
  for (const maxExtraTerms of [12, 40]) {
    assert.deepEqual(
      search('close account', { graph: { expand: true, maxExtraTerms } }),
      ['close', 'glossary', 'audit']
    );
  }
});

test('claim graph terms still find pages without a word of the question', () => {
  const graph = { expand: true };
  assert.deepEqual(search('account', { graph }), [
    'glossary',
    'close',
    'audit',
  ]);
  // Filters apply to these pages too.
  assert.deepEqual(search('account', { graph, namespace: 'finance' }), [
    'audit',
  ]);
  assert.deepEqual(search('account', { graph, source: 'close' }), ['close']);
  assert.deepEqual(
    search('account', { graph, requirePhrases: ['customer money'] }),
    ['glossary', 'audit']
  );
});
