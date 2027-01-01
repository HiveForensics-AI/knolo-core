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

function makeBaseResult() {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'source', bytes: new TextEncoder().encode('history'), meta: {} },
    ],
  });
  return queryKnowledgeImageV5(image, 'FROM source WHERE kind = "source" LIMIT 10');
}

function signHistoryEntry(entryBody) {
  const entryRoot = digestDomain('query-history-entry', canonicalCbor(entryBody));
  const entry = { ...entryBody, entryRoot };
  const historyRoot = digestDomain(
    'query-history',
    canonicalCbor({ entries: [entry], version: 1 })
  );
  return { version: 1, entries: [entry], historyRoot };
}

test('verifyKnowledgeQueryHistoryV5 rejects negative at (-1), negative zero, and sparse entries', () => {
  const result = makeBaseResult();
  const empty = createKnowledgeQueryHistoryV5();

  // Negative timestamp (-1) with matching roots must still be rejected.
  const negativeAtHistory = signHistoryEntry({
    at: -1,
    plan: result.plan,
    planRoot: result.planRoot,
    resultRoot: result.resultRoot,
    sequence: 1,
    stateRoot: result.stateRoot,
    version: 1,
  });
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(negativeAtHistory),
    /malformed|time/i
  );
  const negativeAtBytes = canonicalCbor({
    entries: negativeAtHistory.entries,
    historyRoot: negativeAtHistory.historyRoot,
    version: 1,
  });
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(negativeAtBytes),
    /malformed|time/i
  );

  // Negative zero timestamps must be rejected.
  assert.throws(
    () => appendKnowledgeQueryHistoryV5(empty, result, -0),
    /non-negative safe integer|malformed/i
  );

  // Sparse entries array must fail closed instead of skipping holes via forEach().
  const valid = appendKnowledgeQueryHistoryV5(empty, result, 10);
  const sparseEntries = [valid.entries[0]];
  sparseEntries.length = 2;
  assert.throws(
    () =>
      verifyKnowledgeQueryHistoryV5({
        version: 1,
        entries: sparseEntries,
        historyRoot: valid.historyRoot,
      }),
    /malformed/i
  );
});

test('deserializeKnowledgeQueryHistoryV1 rejects non-equality filter.op instead of coercing it', () => {
  const result = makeBaseResult();
  const valid = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    10
  );
  const tamperedEntry = structuredClone(valid.entries[0]);
  tamperedEntry.plan.filters[0].op = '!=';
  const tamperedBytes = canonicalCbor({
    entries: [tamperedEntry],
    historyRoot: valid.historyRoot,
    version: 1,
  });
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(tamperedBytes),
    /filter/i
  );

  const missingOpEntry = structuredClone(valid.entries[0]);
  delete missingOpEntry.plan.filters[0].op;
  const missingOpBytes = canonicalCbor({
    entries: [missingOpEntry],
    historyRoot: valid.historyRoot,
    version: 1,
  });
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(missingOpBytes),
    /filter/i
  );
});

test('V5 query history rejects falsy orderBy/joins, sparse plan arrays, non-Uint8Array input, and inherited properties', () => {
  const result = makeBaseResult();
  const empty = createKnowledgeQueryHistoryV5();

  for (const badOrderBy of [null, false, 0, '']) {
    const plan = { ...result.plan, orderBy: badOrderBy };
    const planRoot = digestDomain('query-plan', canonicalCbor(plan));
    assert.throws(
      () =>
        appendKnowledgeQueryHistoryV5(
          empty,
          { ...result, plan, planRoot },
          10
        ),
      /ordering/i
    );
  }

  for (const badJoins of [null, false, 0, '']) {
    const plan = { ...result.plan, joins: badJoins };
    const planRoot = digestDomain('query-plan', canonicalCbor(plan));
    assert.throws(
      () =>
        appendKnowledgeQueryHistoryV5(
          empty,
          { ...result, plan, planRoot },
          10
        ),
      /joins/i
    );
  }

  const sparseFilters = [];
  sparseFilters.length = 1;
  assert.throws(
    () =>
      appendKnowledgeQueryHistoryV5(
        empty,
        { ...result, plan: { ...result.plan, filters: sparseFilters } },
        10
      ),
    /filter|plan/i
  );

  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1('not-bytes'),
    /uint8array|malformed/i
  );

  // Inherited Object.prototype.version must not validate an object missing own version.
  const valid = appendKnowledgeQueryHistoryV5(empty, result, 10);
  const missingVersion = {
    entries: valid.entries,
    historyRoot: valid.historyRoot,
  };
  Object.defineProperty(Object.prototype, 'version', {
    value: 1,
    configurable: true,
  });
  try {
    assert.throws(
      () => verifyKnowledgeQueryHistoryV5(missingVersion),
      /malformed/i
    );
  } finally {
    delete Object.prototype.version;
  }

  // Valid round-trip remains untouched.
  const roundTripped = deserializeKnowledgeQueryHistoryV1(
    serializeKnowledgeQueryHistoryV1(valid)
  );
  assert.deepEqual(roundTripped, valid);
});
