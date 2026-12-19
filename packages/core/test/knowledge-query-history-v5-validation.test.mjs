import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  digestDomain,
  verifyKnowledgeQueryHistoryV5,
} from '../dist/index.js';

function sampleResult() {
  const plan = {
    version: 1,
    source: 'knowledge-image-v5',
    kind: null,
    filters: [{ field: 'id', op: '=', value: 'doc-1' }],
    search: null,
    limit: 5,
  };
  return {
    version: 1,
    stateRoot: `sha256-${'a'.repeat(64)}`,
    plan,
    planRoot: digestDomain('query-plan', canonicalCbor(plan)),
    resultRoot: `sha256-${'b'.repeat(64)}`,
    hits: [],
  };
}

test('V5 query history rejects negative zero timestamps, sparse entry arrays, and null optional plan fields', () => {
  const result = sampleResult();
  const empty = createKnowledgeQueryHistoryV5();

  assert.throws(
    () => appendKnowledgeQueryHistoryV5(empty, result, -0),
    /non-negative safe integer/
  );

  const history = appendKnowledgeQueryHistoryV5(empty, result, 100);
  verifyKnowledgeQueryHistoryV5(history);

  // Sparse entries array must fail closed instead of skipping holes via forEach.
  const sparseEntries = new Array(2);
  sparseEntries[0] = history.entries[0];
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5({ ...history, entries: sparseEntries }),
    /Malformed V5 query history entry/
  );

  // Null optional fields on plan must fail closed instead of passing truthy checks.
  for (const field of ['orderBy', 'joins', 'textQuery']) {
    const badResult = {
      ...result,
      plan: { ...result.plan, [field]: null },
    };
    assert.throws(
      () => appendKnowledgeQueryHistoryV5(empty, badResult, 100),
      /Malformed V5 query history/
    );
  }
});

test('deserializeKnowledgeQueryHistoryV1 rejects CBOR filter operators other than "="', () => {
  const result = sampleResult();
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    100
  );
  const entry = history.entries[0];
  const tamperedEntry = {
    ...entry,
    plan: {
      ...entry.plan,
      filters: [{ field: 'id', op: '!=', value: 'doc-1' }],
    },
  };
  const cborBytes = canonicalCbor({
    entries: [tamperedEntry],
    historyRoot: history.historyRoot,
    version: 1,
  });

  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(cborBytes),
    /Malformed V5 query history filter/
  );
});
