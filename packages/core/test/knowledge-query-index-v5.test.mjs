import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  deserializeKnowledgeQueryIndexV1,
  parseKnowledgeQueryV5,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryIndexV1,
  verifyKnowledgeQueryIndexV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

function image() {
  return createKnowledgeImageV5({ objects: [
    { kind: 'source', bytes: new TextEncoder().encode('Alpha source'), meta: { owner: 'Team A', rank: 1 } },
    { kind: 'chunk', bytes: new TextEncoder().encode('Beta chunk'), meta: { owner: 'Team B', rank: 2 } },
    { kind: 'metadata', bytes: new TextEncoder().encode('Runtime metadata'), meta: { owner: 'Team A', rank: 3 } },
  ] });
}

test('V5 query index is deterministic, state-root-bound, and preserves query roots', () => {
  const current = image();
  const index = createKnowledgeQueryIndexV5(current);
  const expression = 'FROM * WHERE meta.owner = "team a" ORDER BY meta.rank ASC LIMIT 10';
  const scanned = queryKnowledgeImageV5(current, expression);
  const indexed = queryKnowledgeImageV5(current, expression, index);
  verifyKnowledgeQueryIndexV5(current, index);
  assert.deepEqual(indexed.hits, scanned.hits);
  assert.equal(indexed.resultRoot, scanned.resultRoot);
  assert.deepEqual(deserializeKnowledgeQueryIndexV1(serializeKnowledgeQueryIndexV1(index)), index);
  assert.equal(createKnowledgeQueryIndexV5(current).indexRoot, index.indexRoot);
});

test('V5 query indexes preserve bytes and scan results without TextEncoder', () => {
  const current = image();
  const index = createKnowledgeQueryIndexV5(current);
  const bytes = serializeKnowledgeQueryIndexV1(index);
  const expression = 'FROM * WHERE meta.owner = "team a"';
  const scanned = queryKnowledgeImageV5(current, expression);
  assert.equal(scanned.hits.length, 2);

  const original = globalThis.TextEncoder;
  try {
    globalThis.TextEncoder = undefined;
    assert.deepEqual(
      queryKnowledgeImageV5(current, expression, index),
      scanned
    );
    const rebuilt = createKnowledgeQueryIndexV5(current);
    assert.deepEqual(serializeKnowledgeQueryIndexV1(rebuilt), bytes);
    assert.deepEqual(deserializeKnowledgeQueryIndexV1(bytes), index);
  } finally {
    globalThis.TextEncoder = original;
  }
});

test('V5 query index rejects stale, corrupted, and malformed indexes', () => {
  const current = image();
  const index = createKnowledgeQueryIndexV5(current);
  const other = createKnowledgeImageV5({ objects: [{ kind: 'source', bytes: new TextEncoder().encode('other'), meta: {} }] });
  assert.throws(() => verifyKnowledgeQueryIndexV5(other, index), /state root|contents|malformed/i);
  const tampered = { ...index, objectIds: [...index.objectIds].reverse() };
  assert.throws(() => verifyKnowledgeQueryIndexV5(current, tampered), /sorted|root|contents/i);
  assert.throws(() => queryKnowledgeImageV5(current, parseKnowledgeQueryV5('FROM source LIMIT 1'), tampered), /sorted|root|contents/i);
});

test('V5 indexed structured filters preserve mixed-case metadata matches and replay', () => {
  const current = createKnowledgeImageV5({
    objects: [
      {
        kind: 'source',
        bytes: new TextEncoder().encode('Guide'),
        meta: { docId: 'guide', pageNumber: 3, isPublic: true, ownerId: null },
      },
      {
        kind: 'source',
        bytes: new TextEncoder().encode('Other source'),
        meta: { docid: 'guide', pagenumber: 3, ispublic: true, ownerid: null },
      },
    ],
  });
  const index = deserializeKnowledgeQueryIndexV1(
    serializeKnowledgeQueryIndexV1(createKnowledgeQueryIndexV5(current))
  );
  const guide = current.objects.find((object) => object.meta.docId === 'guide');
  for (const [field, value] of [
    ['meta.docId', 'guide'],
    ['meta.pageNumber', 3],
    ['meta.isPublic', true],
    ['meta.ownerId', null],
  ]) {
    const plan = {
      ...parseKnowledgeQueryV5('FROM source'),
      filters: [{ field, op: '=', value }],
    };
    const scanned = queryKnowledgeImageV5(current, plan);
    assert.deepEqual(scanned.hits.map((hit) => hit.objectId), [guide.id], field);
    const indexed = queryKnowledgeImageV5(current, plan, index);
    assert.deepEqual(indexed, scanned, field);
    assert.equal(plan.filters[0].field, field);
    verifyKnowledgeQueryResultV5(current, indexed);
  }
});

test('V5 index keys keep metadata casing independent of the meta prefix', () => {
  const current = createKnowledgeImageV5({
    objects: [{ kind: 'source', bytes: new Uint8Array(), meta: { Σ: 'sum' } }],
  });
  const index = createKnowledgeQueryIndexV5(current);
  assert.deepEqual(index.fieldPostings['6:meta.σ|string:3:sum'], index.objectIds);
  const plan = {
    ...parseKnowledgeQueryV5('FROM source'),
    filters: [{ field: 'meta.Σ', op: '=', value: 'sum' }],
  };
  assert.equal(queryKnowledgeImageV5(current, plan, index).hits.length, 1);
});

test('V5 query index keeps integer metadata matches found by a full scan', () => {
  const current = image();
  const index = createKnowledgeQueryIndexV5(current);
  for (const expression of [
    'FROM * WHERE meta.rank = 1',
    'FROM chunk WHERE meta.rank = 2',
    'FROM * WHERE meta.owner = "team a" AND meta.rank = 3',
  ]) {
    const scanned = queryKnowledgeImageV5(current, expression);
    const indexed = queryKnowledgeImageV5(current, expression, index);
    assert.equal(scanned.hits.length, 1, expression);
    assert.deepEqual(indexed.hits, scanned.hits, expression);
    assert.equal(indexed.resultRoot, scanned.resultRoot, expression);
  }
});
