import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  deserializeKnowledgeQueryIndexV1,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryIndexV1,
  verifyKnowledgeQueryIndexV5,
} from '../dist/index.js';

const enc = new TextEncoder();

function makeImage(count = 40, tag = 'base') {
  const objects = [];
  for (let i = 0; i < count; i += 1) {
    objects.push({
      kind: i % 4 === 0 ? 'source' : 'chunk',
      bytes: enc.encode(`${tag} object body ${i}`),
      meta: { tenant: `t${i % 5}`, bucket: i % 3, rank: i },
    });
  }
  return createKnowledgeImageV5({ objects });
}

test('warm expectedIndexRoot cache still rejects tampered postings, wrong stateRoot, and wrong indexRoot', () => {
  const image = makeImage(20, 'tamper-check');
  const otherImage = makeImage(20, 'other-image');
  // Populates the stateRoot -> expectedIndexRoot cache.
  const index = createKnowledgeQueryIndexV5(image);
  verifyKnowledgeQueryIndexV5(image, index);

  // Tampered kindPostings (dropped entry).
  const tamperedKind = structuredClone(index);
  tamperedKind.kindPostings.chunk = tamperedKind.kindPostings.chunk.slice(1);
  assert.throws(
    () => verifyKnowledgeQueryIndexV5(image, tamperedKind),
    /root mismatch|do not match/i
  );
  assert.throws(
    () => queryKnowledgeImageV5(image, 'FROM chunk LIMIT 5', tamperedKind),
    /root mismatch|do not match/i
  );

  // Tampered fieldPostings.
  const tamperedField = structuredClone(index);
  const firstFieldKey = Object.keys(tamperedField.fieldPostings)[0];
  tamperedField.fieldPostings[firstFieldKey] = [];
  assert.throws(
    () => verifyKnowledgeQueryIndexV5(image, tamperedField),
    /root mismatch|do not match/i
  );

  // Wrong indexRoot.
  const tamperedRoot = {
    ...structuredClone(index),
    indexRoot: `sha256-${'0'.repeat(64)}`,
  };
  assert.throws(
    () => verifyKnowledgeQueryIndexV5(image, tamperedRoot),
    /root mismatch/i
  );

  // Index built for another image (wrong stateRoot).
  const otherIndex = createKnowledgeQueryIndexV5(otherImage);
  assert.throws(
    () => verifyKnowledgeQueryIndexV5(image, otherIndex),
    /Malformed V5 query index/i
  );
  assert.throws(
    () => queryKnowledgeImageV5(image, 'FROM chunk LIMIT 5', otherIndex),
    /Malformed V5 query index/i
  );
});

test('queryKnowledgeImageV5 uses verified snapshot once to block index getter TOCTOU', () => {
  const image = makeImage(16, 'toctou');
  const baseline = createKnowledgeQueryIndexV5(image);

  let fieldPostingsReads = 0;
  const guardedIndex = {
    version: baseline.version,
    stateRoot: baseline.stateRoot,
    objectIds: baseline.objectIds,
    kindPostings: baseline.kindPostings,
    indexRoot: baseline.indexRoot,
  };
  Object.defineProperty(guardedIndex, 'fieldPostings', {
    enumerable: true,
    get() {
      fieldPostingsReads += 1;
      // Second read attempts to return empty postings after verification.
      return fieldPostingsReads === 1 ? baseline.fieldPostings : {};
    },
  });

  const expected = queryKnowledgeImageV5(
    image,
    'FROM chunk WHERE meta.tenant = "t1" LIMIT 10'
  );
  const actual = queryKnowledgeImageV5(
    image,
    'FROM chunk WHERE meta.tenant = "t1" LIMIT 10',
    guardedIndex
  );
  assert.equal(fieldPostingsReads, 1);
  assert.deepEqual(actual.hits, expected.hits);
  assert.equal(actual.resultRoot, expected.resultRoot);
});

test('repeated indexed queries match unindexed results and handle deserialized indexes + LRU eviction', () => {
  const image = makeImage(50, 'parity');
  const index = createKnowledgeQueryIndexV5(image);
  const roundTripped = deserializeKnowledgeQueryIndexV1(
    serializeKnowledgeQueryIndexV1(index)
  );

  const expressions = [
    'FROM chunk WHERE meta.tenant = "t0" LIMIT 20',
    'FROM chunk WHERE meta.tenant = "t2" AND meta.bucket = 1 LIMIT 20',
    'FROM source WHERE meta.bucket = 0 LIMIT 20',
    'FROM * WHERE meta.rank = 7 LIMIT 10',
  ];

  for (const expr of expressions) {
    const unindexed = queryKnowledgeImageV5(image, expr);
    const indexed = queryKnowledgeImageV5(image, expr, roundTripped);
    assert.deepEqual(indexed.hits, unindexed.hits);
    assert.equal(indexed.planRoot, unindexed.planRoot);
    assert.equal(indexed.resultRoot, unindexed.resultRoot);
  }

  // Exercise LRU eviction (>64 distinct images) and verify original image still validates cleanly.
  for (let i = 0; i < 70; i += 1) {
    const tmp = createKnowledgeImageV5({
      objects: [{ kind: 'chunk', bytes: enc.encode(`evict-${i}`), meta: {} }],
    });
    const tmpIdx = createKnowledgeQueryIndexV5(tmp);
    verifyKnowledgeQueryIndexV5(tmp, tmpIdx);
  }
  verifyKnowledgeQueryIndexV5(image, roundTripped);
  const afterEviction = queryKnowledgeImageV5(
    image,
    expressions[0],
    roundTripped
  );
  const baseline = queryKnowledgeImageV5(image, expressions[0]);
  assert.deepEqual(afterEviction.hits, baseline.hits);
  assert.equal(afterEviction.resultRoot, baseline.resultRoot);
});
