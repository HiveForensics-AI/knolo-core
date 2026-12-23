import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  parseKnowledgeQueryV5,
  queryKnowledgeImageV5,
} from '../dist/index.js';

test('V5 EQL canonicalizes -0 WHERE literals and rejects sparse/malformed plan filters and terms', () => {
  const plan = parseKnowledgeQueryV5('FROM chunk WHERE meta.rank = -0 LIMIT 5');
  assert.equal(Object.is(plan.filters[0].value, -0), false);
  assert.equal(plan.filters[0].value, 0);

  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('hello world'),
        meta: { rank: 0 },
      },
    ],
  });
  const sparseFilters = [];
  sparseFilters.length = 1;
  assert.throws(
    () =>
      queryKnowledgeImageV5(image, {
        version: 1,
        source: 'knowledge-image-v5',
        kind: 'chunk',
        filters: sparseFilters,
        search: null,
        limit: 5,
      }),
    /Malformed V5 query plan filter/
  );
  assert.throws(
    () =>
      queryKnowledgeImageV5(image, {
        version: 1,
        source: 'knowledge-image-v5',
        kind: 'chunk',
        filters: [{ field: 'meta.rank', op: '=', value: -0 }],
        search: null,
        limit: 5,
      }),
    /Malformed V5 query plan filter/
  );
  const sparseTerms = [];
  sparseTerms.length = 1;
  assert.throws(
    () =>
      queryKnowledgeImageV5(image, {
        version: 1,
        source: 'knowledge-image-v5',
        kind: 'chunk',
        filters: [],
        search: null,
        limit: 5,
        textQuery: { mode: 'all', rank: 'id', terms: sparseTerms },
      }),
    /Malformed V5 text query term/
  );
});
