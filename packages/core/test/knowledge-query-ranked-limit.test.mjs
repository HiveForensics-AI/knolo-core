import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  parseKnowledgeQueryV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

const encode = (text) => new TextEncoder().encode(text);

test('ranked LIMIT uses only rows that pass every join, even after several reductions', () => {
  const sources = Array.from({ length: 24 }, (_, i) => ({
    kind: 'source',
    bytes: encode(`source ${i}`),
    meta: { ref: 'a', ...(i % 5 ? { priority: i % 3 } : {}) },
  }));
  const ordered = createKnowledgeImageV5({ objects: sources }).objects;
  // The first eight sources in ID order pass the first join but fail the
  // second. Each remaining source joins to two different chunks.
  const chunks = ordered.slice(8).flatMap(({ id }) =>
    ['one', 'two'].map((text) => ({
      kind: 'chunk',
      bytes: encode(text),
      meta: { owner: id },
    }))
  );
  const image = createKnowledgeImageV5({
    objects: [
      ...sources,
      ...chunks,
      { kind: 'metadata', bytes: encode('tag'), meta: { key: 'a' } },
    ],
  });
  const index = createKnowledgeQueryIndexV5(image);
  const from =
    'FROM source JOIN metadata ON meta.ref = meta.key JOIN chunk ON id = meta.owner';
  for (const order of [
    'id ASC',
    'id DESC',
    'meta.priority ASC',
    'meta.priority DESC',
  ]) {
    const plan = parseKnowledgeQueryV5(`${from} ORDER BY ${order} LIMIT 1000`);
    const all = queryKnowledgeImageV5(image, plan).hits;
    assert.equal(all.length, 16);
    assert.ok(all.every((hit) => hit.joinedObjectIds.length === 3));
    for (const limit of [1, 3, 8, 9]) {
      const result = queryKnowledgeImageV5(image, { ...plan, limit }, index);
      assert.deepEqual(result.hits, all.slice(0, limit));
      verifyKnowledgeQueryResultV5(image, result);
    }
  }
});

test('a late relevance winner and equally scored rows survive a small LIMIT', () => {
  const objects = Array.from({ length: 40 }, (_, i) => ({
    kind: 'chunk',
    bytes: encode(`log ${i}\n${'page '.repeat(1 + (i % 5))}`),
    meta: {},
  }));
  const image = createKnowledgeImageV5({ objects });
  const plan = {
    ...parseKnowledgeQueryV5('FROM chunk LIMIT 1000'),
    textQuery: {
      mode: 'all',
      terms: [{ text: 'page', phrase: false }],
      rank: 'relevance',
    },
  };
  const full = queryKnowledgeImageV5(image, plan);
  assert.equal(full.hits.length, objects.length);
  const expected = full.hits.slice(0, 3);
  assert.ok(
    expected.some(
      (hit) => image.objects.findIndex((obj) => obj.id === hit.objectId) >= 6
    )
  );
  const result = queryKnowledgeImageV5(image, { ...plan, limit: 3 });
  assert.deepEqual(result.hits, expected);
  verifyKnowledgeQueryResultV5(image, result);
});
