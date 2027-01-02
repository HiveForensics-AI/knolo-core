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

test('V5 query history validators fail closed on revoked proxies, throwing traps, and -0 array lengths', () => {
  const { result, history } = makeFixture();
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedArr = Proxy.revocable([], {});
  revokedArr.revoke();

  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(revokedObj.proxy),
    /Malformed V5 query history\. history must be a plain object\./
  );
  assert.throws(
    () =>
      verifyKnowledgeQueryHistoryV5({ ...history, entries: revokedArr.proxy }),
    /Malformed V5 query history\. history\.entries must be an array\./
  );
  const negZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5({ ...history, entries: negZeroArr }),
    /Malformed V5 query history\. history\.entries must be an array\./
  );
  assert.throws(
    () =>
      verifyKnowledgeQueryHistoryV5({
        ...history,
        entries: [revokedObj.proxy],
      }),
    /Malformed V5 query history entry\. entries\[0\] must be a plain object\./
  );

  const badFilters = structuredClone(history);
  badFilters.entries[0].plan.filters = revokedArr.proxy;
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(badFilters),
    /Malformed V5 query history plan\. entries\[0\]\.plan\.filters must be an array\./
  );

  const badJoins = structuredClone(history);
  badJoins.entries[0].plan.joins = revokedArr.proxy;
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(badJoins),
    /Malformed V5 query history joins\. entries\[0\]\.plan\.joins must be an array\./
  );

  const badTerms = structuredClone(history);
  badTerms.entries[0].plan.textQuery = {
    mode: 'all',
    rank: 'id',
    terms: revokedArr.proxy,
  };
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(badTerms),
    /Malformed V5 query history text query\. entries\[0\]\.plan\.textQuery\.terms must be an array\./
  );

  assert.throws(
    () => appendKnowledgeQueryHistoryV5(history, revokedObj.proxy, 20),
    /Malformed V5 query result for history\. result must be a plain object\./
  );
  const throwingResult = {
    ...result,
    get plan() {
      throw new TypeError('plan-boom');
    },
  };
  assert.throws(
    () => appendKnowledgeQueryHistoryV5(history, throwingResult, 20),
    /Malformed V5 query history plan\. result\.plan must be a plain object\./
  );
  assert.throws(
    () => deserializeKnowledgeQueryHistoryV1(revokedObj.proxy),
    /Malformed V5 query history bytes: expected Uint8Array\./
  );
});

test('V5 query history validatePlan reads orderBy.direction, join.kind, and term.text only once', () => {
  const { history } = makeFixture();

  // Before fix, reading term.text twice crashed with raw TypeError on null.length.
  let termReads = 0;
  const flipTerm = structuredClone(history);
  flipTerm.entries[0].plan.textQuery = {
    mode: 'all',
    rank: 'id',
    terms: [
      {
        get text() {
          termReads += 1;
          return termReads === 1 ? 'hello' : null;
        },
        phrase: false,
      },
    ],
  };
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(flipTerm),
    /V5 query history plan root mismatch/
  );

  let badTermReads = 0;
  const badTerm = structuredClone(history);
  badTerm.entries[0].plan.textQuery = {
    mode: 'all',
    rank: 'id',
    terms: [
      {
        get text() {
          badTermReads += 1;
          return '';
        },
        phrase: false,
      },
    ],
  };
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(badTerm),
    /Malformed V5 query history text query\. entries\[0\]\.plan\.textQuery\.terms\[0\]\.text must be a non-empty string\./
  );
  assert.equal(badTermReads, 1);

  let dirReads = 0;
  const flipOrder = structuredClone(history);
  flipOrder.entries[0].plan.orderBy = {
    field: 'id',
    get direction() {
      dirReads += 1;
      return dirReads === 1 ? 'sideways' : 'asc';
    },
  };
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(flipOrder),
    /Malformed V5 query history ordering\. entries\[0\]\.plan\.orderBy\.direction must be "asc" or "desc"\./
  );
  assert.equal(dirReads, 1);

  let kindReads = 0;
  const flipJoin = structuredClone(history);
  flipJoin.entries[0].plan.joins = [
    {
      leftField: 'a',
      rightField: 'b',
      get kind() {
        kindReads += 1;
        return kindReads === 1 ? 42 : 'source';
      },
    },
  ];
  assert.throws(
    () => verifyKnowledgeQueryHistoryV5(flipJoin),
    /Malformed V5 query history joins\. entries\[0\]\.plan\.joins\[0\]\.kind must be a string or null\./
  );
  assert.equal(kindReads, 1);
});
