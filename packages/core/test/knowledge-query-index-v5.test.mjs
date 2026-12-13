import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compressKnowledgeImageV5,
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  deserializeKnowledgeQueryIndexV1,
  parseKnowledgeQueryV5,
  queryIndexFromKnowledgeImageV5,
  queryKnowledgeImageV5,
  serializeCompressedKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
  verifyKnowledgeQueryIndexV5,
} from '../dist/index.js';
import {
  encodeVqfEnvelope,
  VQF_QUERY_INDEX_CODEC_KIND,
} from '../dist/compression/vqf1/envelope.js';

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

test('V5 query index rejects stale, corrupted, and malformed indexes', () => {
  const current = image();
  const index = createKnowledgeQueryIndexV5(current);
  const other = createKnowledgeImageV5({ objects: [{ kind: 'source', bytes: new TextEncoder().encode('other'), meta: {} }] });
  assert.throws(() => verifyKnowledgeQueryIndexV5(other, index), /state root|contents|malformed/i);
  const tampered = { ...index, objectIds: [...index.objectIds].reverse() };
  assert.throws(() => verifyKnowledgeQueryIndexV5(current, tampered), /sorted|root|contents/i);
  assert.throws(() => queryKnowledgeImageV5(current, parseKnowledgeQueryV5('FROM source LIMIT 1'), tampered), /sorted|root|contents/i);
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

test('V5 query index keeps kinds named like Object.prototype members', () => {
  for (const kind of ['constructor', '__proto__']) {
    const current = createKnowledgeImageV5({
      objects: Array.from({ length: 24 }, (_, i) => ({
        kind: i % 2 ? kind : 'source',
        bytes: new TextEncoder().encode(`object ${i}`),
        meta: { owner: `team ${i % 3}` },
      })),
    });
    const index = createKnowledgeQueryIndexV5(current);
    assert.equal(Object.getPrototypeOf(index.kindPostings), Object.prototype);
    assert.equal(Object.hasOwn(index.kindPostings, kind), true);
    assert.equal(index.kindPostings[kind].length, 12);
    for (const expression of [
      `FROM ${kind} LIMIT 50`,
      `FROM ${kind} WHERE meta.owner = "team 1" LIMIT 50`,
    ]) {
      const scanned = queryKnowledgeImageV5(current, expression);
      const indexed = queryKnowledgeImageV5(current, expression, index);
      assert.ok(scanned.hits.length > 0, expression);
      assert.deepEqual(indexed.hits, scanned.hits, expression);
      assert.equal(indexed.resultRoot, scanned.resultRoot, expression);
    }
    const logical = serializeKnowledgeQueryIndexV1(index);
    assert.deepEqual(deserializeKnowledgeQueryIndexV1(logical), index);
    const envelope = encodeVqfEnvelope(VQF_QUERY_INDEX_CODEC_KIND, logical);
    assert.ok(envelope.bytes.length < logical.length);
    assert.deepEqual(deserializeKnowledgeQueryIndexV1(envelope.bytes), index);
    assert.deepEqual(
      deserializeKnowledgeQueryIndexV1(
        serializeCompressedKnowledgeQueryIndexV1(index)
      ),
      index
    );
    const attached = queryIndexFromKnowledgeImageV5(
      compressKnowledgeImageV5(current.bytes, { index: true })
    );
    assert.equal(attached?.indexRoot, index.indexRoot);
  }
});

test('V5 query index does not read inherited postings for absent kinds', () => {
  const current = image();
  const index = createKnowledgeQueryIndexV5(current);
  for (const kind of ['constructor', '__proto__']) {
    const expression = `FROM ${kind} LIMIT 10`;
    const scanned = queryKnowledgeImageV5(current, expression);
    const indexed = queryKnowledgeImageV5(current, expression, index);
    assert.equal(scanned.hits.length, 0, expression);
    assert.deepEqual(indexed.hits, scanned.hits, expression);
    assert.equal(indexed.resultRoot, scanned.resultRoot, expression);
  }
});
