import assert from 'node:assert/strict';
import test from 'node:test';
import {
  candidateObjectIdsForKnowledgeQueryIndexV1,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  deserializeKnowledgeQueryIndexV1,
  digestDomain,
  openKnowledgeImageV5,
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

test('V5 EQL finds both Team A objects by owner with and without an index', () => {
  const current = image();
  const index = createKnowledgeQueryIndexV5(current);
  const expression = 'FROM * WHERE meta.owner = "Team A"';
  const scanned = queryKnowledgeImageV5(current, expression);
  assert.deepEqual(scanned.hits.map((hit) => hit.kind).sort(), [
    'metadata',
    'source',
  ]);
  assert.deepEqual(queryKnowledgeImageV5(current, expression, index), scanned);
});

test('V5 structured filters match EQL case and whitespace without rewriting the plan', () => {
  const current = image();
  const index = createKnowledgeQueryIndexV5(current);
  const expected = queryKnowledgeImageV5(current, 'FROM * WHERE meta.owner = "Team A"');
  const reader = openKnowledgeImageV5(current.bytes);
  const owner = reader.getObject(expected.hits[0].objectId).meta.owner;
  assert.equal(owner, 'Team A');

  for (const value of [owner, '\tteam   a\n']) {
    const plan = {
      ...parseKnowledgeQueryV5('FROM *'),
      filters: [{ field: 'meta.owner', op: '=', value }],
    };
    const original = structuredClone(plan);
    const planRoot = digestDomain('query-plan', canonicalCbor(original));
    assert.deepEqual(
      candidateObjectIdsForKnowledgeQueryIndexV1(index, plan),
      new Set(expected.hits.map((hit) => hit.objectId))
    );
    const scanned = queryKnowledgeImageV5(current, plan);
    const indexed = queryKnowledgeImageV5(current, plan, index);
    assert.deepEqual(scanned.hits, expected.hits, JSON.stringify(value));
    assert.deepEqual(indexed, scanned);
    assert.deepEqual(plan, original);
    assert.deepEqual(scanned.plan, original);
    assert.equal(scanned.planRoot, planRoot);
    verifyKnowledgeQueryResultV5(current, indexed);
  }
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
