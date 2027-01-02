import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  digestDomain,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
} from '../dist/index.js';

test('V5 query history is append-only, deterministic, and replay-verifiable', () => {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'source', bytes: new TextEncoder().encode('history'), meta: {} },
    ],
  });
  const first = queryKnowledgeImageV5(image, 'FROM source LIMIT 10');
  const second = queryKnowledgeImageV5(
    image,
    'FROM * SEARCH "history" LIMIT 10'
  );
  const empty = createKnowledgeQueryHistoryV5();
  const recorded = appendKnowledgeQueryHistoryV5(empty, first, 10);
  const complete = appendKnowledgeQueryHistoryV5(recorded, second, 20);
  verifyKnowledgeQueryHistoryV5(complete);
  assert.equal(complete.entries.length, 2);
  assert.equal(complete.entries[0].sequence, 1);
  assert.equal(complete.entries[1].sequence, 2);
  assert.deepEqual(
    deserializeKnowledgeQueryHistoryV1(
      serializeKnowledgeQueryHistoryV1(complete)
    ),
    complete
  );
  assert.equal(
    appendKnowledgeQueryHistoryV5(empty, first, 10).historyRoot,
    recorded.historyRoot
  );
});

test('V5 query history rejects backwards time and tampering', () => {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'source', bytes: new TextEncoder().encode('history'), meta: {} },
    ],
  });
  const result = queryKnowledgeImageV5(image, 'FROM source LIMIT 1');
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    10
  );
  assert.throws(
    () => appendKnowledgeQueryHistoryV5(history, result, 9),
    /backwards/i
  );
  assert.throws(
    () =>
      verifyKnowledgeQueryHistoryV5({
        ...history,
        historyRoot: 'sha256-' + '0'.repeat(64),
      }),
    /root/i
  );
  const tampered = {
    ...history,
    entries: [
      { ...history.entries[0], resultRoot: 'sha256-' + '1'.repeat(64) },
    ],
  };
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(tampered),
    /entry root|plan root/i
  );
});

test('V5 query history treats undefined optional plan fields as omitted', () => {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'source', bytes: new TextEncoder().encode('history'), meta: {} },
    ],
  });
  const result = queryKnowledgeImageV5(image, 'FROM source LIMIT 1');
  const plan = {
    ...result.plan,
    orderBy: undefined,
    joins: undefined,
    textQuery: undefined,
  };
  const empty = createKnowledgeQueryHistoryV5();
  const expected = appendKnowledgeQueryHistoryV5(empty, result, 10);
  assert.deepEqual(
    appendKnowledgeQueryHistoryV5(empty, { ...result, plan }, 10),
    expected
  );
  const history = {
    ...expected,
    entries: [{ ...expected.entries[0], plan }],
  };
  verifyKnowledgeQueryHistoryV5(history);
  assert.deepEqual(
    deserializeKnowledgeQueryHistoryV1(
      serializeKnowledgeQueryHistoryV1(history)
    ),
    expected
  );
});

test('V5 query history round-trips a textQuery plan', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('billing notes'),
        meta: { path: 'billing.md' },
      },
    ],
  });
  const result = queryKnowledgeImageV5(image, {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 5,
    textQuery: {
      mode: 'partial',
      rank: 'relevance',
      terms: [{ text: 'billing', phrase: false }],
    },
  });
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    4
  );
  const restored = deserializeKnowledgeQueryHistoryV1(
    serializeKnowledgeQueryHistoryV1(history)
  );
  assert.deepEqual(restored.entries[0].plan, result.plan);
  assert.equal(restored.entries[0].plan.textQuery.mode, 'partial');
  verifyKnowledgeQueryHistoryV5(restored);
});

test('V5 query history rejects negative timestamps, -0, invalid filter ops, and non-canonical extra CBOR fields', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha'),
        meta: { tag: 'v1' },
      },
    ],
  });
  const result = queryKnowledgeImageV5(
    image,
    'FROM chunk WHERE meta.tag = "v1" LIMIT 5'
  );
  const empty = createKnowledgeQueryHistoryV5();

  // Negative-zero timestamp rejected on append.
  assert.throws(
    () => appendKnowledgeQueryHistoryV5(empty, result, -0),
    /non-negative safe integer/i
  );

  // Forged history with at = -1 must be rejected by verifyKnowledgeQueryHistoryV5 (previously passed previousAt = -1).
  const negativeBody = {
    at: -1,
    plan: result.plan,
    planRoot: result.planRoot,
    resultRoot: result.resultRoot,
    sequence: 1,
    stateRoot: result.stateRoot,
    version: 1,
  };
  const negativeEntry = {
    ...negativeBody,
    entryRoot: digestDomain('query-history-entry', canonicalCbor(negativeBody)),
  };
  const negativeHistory = {
    version: 1,
    entries: [negativeEntry],
    historyRoot: digestDomain(
      'query-history',
      canonicalCbor({ entries: [negativeEntry], version: 1 })
    ),
  };
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(negativeHistory),
    /malformed V5 query history entry/i
  );
  assert.throws(
    () =>
      verifyKnowledgeQueryHistoryV5({
        ...negativeHistory,
        entries: [null],
      }),
    /malformed V5 query history entry/i
  );

  // Valid history at = 0 still works.
  const valid = appendKnowledgeQueryHistoryV5(empty, result, 0);
  verifyKnowledgeQueryHistoryV5(valid);
  const serialized = serializeKnowledgeQueryHistoryV1(valid);
  assert.deepEqual(deserializeKnowledgeQueryHistoryV1(serialized), valid);

  // Deserializing CBOR with a non-'=' filter op must fail closed instead of coercing to '='.
  const badOpPlan = {
    ...valid.entries[0].plan,
    filters: [{ field: 'meta.tag', op: '!=', value: 'v1' }],
  };
  const badOpBytes = canonicalCbor({
    ...valid,
    entries: [{ ...valid.entries[0], plan: badOpPlan }],
  });
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(badOpBytes),
    /filter/i
  );

  // Deserializing CBOR with extra unknown fields must fail closed as non-canonical.
  const extraFieldBytes = canonicalCbor({
    ...valid,
    unexpected: true,
  });
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(extraFieldBytes),
    /non-canonical/i
  );
});
