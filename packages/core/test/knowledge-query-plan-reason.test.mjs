import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  queryKnowledgeImageV5,
} from '../dist/index.js';

const image = createKnowledgeImageV5({
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode('Refund within 30 days'),
      meta: { year: 2026 },
    },
  ],
});
const plan = {
  version: 1,
  source: 'knowledge-image-v5',
  kind: null,
  filters: [],
  search: null,
  limit: 10,
};
const textQuery = {
  mode: 'all',
  rank: 'relevance',
  terms: [{ text: 'refund', phrase: false }],
};
const without = (field) =>
  Object.fromEntries(Object.entries(plan).filter(([key]) => key !== field));

test('a refused V5 query plan says which field is wrong', () => {
  for (const [bad, message] of [
    [[plan], 'query plan. It must be an EQL string or a plan object.'],
    [without('version'), 'query plan. version must be the number 1.'],
    [without('source'), 'query plan. source must be "knowledge-image-v5".'],
    [
      without('kind'),
      'query plan. kind must be a string, or null for every kind.',
    ],
    [
      { ...plan, filters: { 'meta.year': 2026 } },
      'query plan. filters must be an array, which can be empty.',
    ],
    [
      without('search'),
      'query plan. search must be a non-empty string, or null.',
    ],
    [
      { ...plan, orderBy: 'meta.year' },
      'query plan ordering. orderBy must be an object with field and direction.',
    ],
    [
      { ...plan, orderBy: { field: 'meta.year', direction: 'DESC' } },
      'query plan ordering. orderBy.direction must be "asc" or "desc".',
    ],
    [
      { ...plan, textQuery: 'refund' },
      'text query. textQuery must be an object with mode, rank and terms.',
    ],
    [
      { ...plan, textQuery: { ...textQuery, mode: 'or' } },
      'text query. textQuery.mode must be "all", "any" or "partial".',
    ],
    [
      { ...plan, textQuery: { mode: 'all', terms: textQuery.terms } },
      'text query. textQuery.rank must be "id" or "relevance".',
    ],
    [
      { ...plan, textQuery: { ...textQuery, terms: 'refund' } },
      'text query. textQuery.terms must be an array.',
    ],
    [
      { ...plan, textQuery: { ...textQuery, terms: ['refund'] } },
      'text query term. textQuery.terms[0] must be an object with text and phrase.',
    ],
    [
      {
        ...plan,
        textQuery: {
          ...textQuery,
          terms: [...textQuery.terms, { text: '', phrase: false }],
        },
      },
      'text query term. textQuery.terms[1].text must be a non-empty string.',
    ],
    [
      { ...plan, textQuery: { ...textQuery, terms: [{ text: 'refund' }] } },
      'text query term. textQuery.terms[0].phrase must be true or false.',
    ],
  ])
    assert.throws(() => queryKnowledgeImageV5(image, bad), {
      name: 'Error',
      message: `Malformed V5 ${message}`,
    });
});

test('other errors of a V5 query plan and good plans do not change', () => {
  assert.equal(
    queryKnowledgeImageV5(image, { ...plan, textQuery }).hits.length,
    1
  );
  assert.throws(() => queryKnowledgeImageV5(image, { ...plan, limit: '10' }), {
    message: 'V5 query plan limit must be between 1 and 1000.',
  });
  // A plan that cannot be read again for the reason keeps the first error.
  let reads = 0;
  const once = {
    ...plan,
    get version() {
      reads += 1;
      if (reads > 1) throw new Error('read twice');
      return 2;
    },
  };
  assert.throws(() => queryKnowledgeImageV5(image, once), {
    message: /^Malformed V5 query plan\./,
  });
  assert.throws(() => queryKnowledgeImageV5(image, null), {
    message: /^Malformed V5 query plan\./,
  });
});
