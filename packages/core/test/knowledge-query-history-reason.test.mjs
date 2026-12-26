import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryHistoryV5,
} from '../dist/index.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'source', bytes: new TextEncoder().encode('history'), meta: {} },
    ],
  });
  const result = queryKnowledgeImageV5(image, 'FROM source LIMIT 10');
  const history = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    result,
    10
  );
  return { image, result, history };
}

test('appendKnowledgeQueryHistoryV5 and verifyKnowledgeQueryHistoryV5 name which field or entry failed', () => {
  const { result, history } = makeFixture();

  assert.throws(
    () => appendKnowledgeQueryHistoryV5(history, { ...result, version: 2 }, 20),
    /Malformed V5 query result for history\. result\.version must be 1\./
  );
  assert.throws(
    () =>
      appendKnowledgeQueryHistoryV5(
        history,
        { ...result, stateRoot: 'bad' },
        20
      ),
    /Malformed V5 query result for history\. result\.stateRoot must be a sha256 digest\./
  );
  assert.throws(
    () => appendKnowledgeQueryHistoryV5(history, result, 5),
    /V5 query history time cannot move backwards\. at \(5\) is earlier than entries\[0\]\.at \(10\)\./
  );

  assert.throws(
    () => verifyKnowledgeQueryHistoryV5({ ...history, version: 9 }),
    /Malformed V5 query history\. history\.version must be 1\./
  );
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5({ ...history, entries: 'nope' }),
    /Malformed V5 query history\. history\.entries must be an array\./
  );
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5({ ...history, historyRoot: 'bad' }),
    /Malformed V5 query history\. history\.historyRoot must be a sha256 digest\./
  );

  const sparseEntries = new Array(1);
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5({ ...history, entries: sparseEntries }),
    /Malformed V5 query history entry\. entries\[0\] must not be a sparse hole\./
  );

  const badSeq = structuredClone(history);
  badSeq.entries[0].sequence = 2;
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(badSeq),
    /Malformed V5 query history entry\. entries\[0\]\.sequence must be 1\./
  );

  const badLimit = structuredClone(history);
  badLimit.entries[0].plan.limit = 0;
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(badLimit),
    /Malformed V5 query history plan\. entries\[0\]\.plan\.limit must be an integer between 1 and 1000\./
  );

  const badFilterOp = structuredClone(history);
  badFilterOp.entries[0].plan.filters = [
    { field: 'kind', op: '!=', value: 'source' },
  ];
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(badFilterOp),
    /Malformed V5 query history filter\. entries\[0\]\.plan\.filters\[0\]\.op must be "="\./
  );

  const badOrder = structuredClone(history);
  badOrder.entries[0].plan.orderBy = { field: 'id', direction: 'sideways' };
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(badOrder),
    /Malformed V5 query history ordering\. entries\[0\]\.plan\.orderBy\.direction must be "asc" or "desc"\./
  );

  const badJoin = structuredClone(history);
  badJoin.entries[0].plan.joins = [
    { kind: null, leftField: 'a', rightField: 42 },
  ];
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(badJoin),
    /Malformed V5 query history joins\. entries\[0\]\.plan\.joins\[0\]\.rightField must be a string\./
  );

  const badTextMode = structuredClone(history);
  badTextMode.entries[0].plan.textQuery = {
    mode: 'fuzzy',
    rank: 'id',
    terms: [{ text: 'hi', phrase: false }],
  };
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(badTextMode),
    /Malformed V5 query history text query\. entries\[0\]\.plan\.textQuery\.mode must be "all", "any", or "partial"\./
  );

  const badTermText = structuredClone(history);
  badTermText.entries[0].plan.textQuery = {
    mode: 'all',
    rank: 'id',
    terms: [{ text: '', phrase: false }],
  };
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(badTermText),
    /Malformed V5 query history text query\. entries\[0\]\.plan\.textQuery\.terms\[0\]\.text must be a non-empty string\./
  );

  const badEntryRoot = structuredClone(history);
  badEntryRoot.entries[0].entryRoot = 'sha256-' + '0'.repeat(64);
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(badEntryRoot),
    /V5 query history entry root mismatch\. entries\[0\]\.entryRoot does not match the entry fields\./
  );
});

test('deserializeKnowledgeQueryHistoryV1 names malformed wire fields', () => {
  assert.throws(
    () =>
      deserializeKnowledgeQueryHistoryV1(
        canonicalCbor({
          version: 1,
          entries: [{ version: 1, sequence: 'bad' }],
          historyRoot: 'sha256-' + 'a'.repeat(64),
        })
      ),
    /Malformed V5 query history integer\. entries\[0\]\.sequence must be a safe integer \(not -0\)\./
  );
});
