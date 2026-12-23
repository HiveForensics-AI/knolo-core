import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendKnowledgeQueryHistoryV5,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
} from '../dist/index.js';

function makeQueryResult() {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('alpha beta'), meta: { source: 'a.md' } },
    ],
  });
  return queryKnowledgeImageV5(image.bytes, {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 10,
  });
}

test('query history reads result and history fields once without TOCTOU during append, verify, and serialize', () => {
  const baseResult = makeQueryResult();
  const empty = createKnowledgeQueryHistoryV5();

  let planRootReads = 0;
  let resultRootReads = 0;
  const trackedResult = { ...baseResult };
  Object.defineProperty(trackedResult, 'planRoot', {
    enumerable: true,
    get() {
      planRootReads += 1;
      return planRootReads === 1 ? baseResult.planRoot : 'sha256-' + '0'.repeat(64);
    },
  });
  Object.defineProperty(trackedResult, 'resultRoot', {
    enumerable: true,
    get() {
      resultRootReads += 1;
      return resultRootReads === 1 ? baseResult.resultRoot : 'sha256-' + 'f'.repeat(64);
    },
  });

  const appended = appendKnowledgeQueryHistoryV5(empty, trackedResult, 100);
  assert.equal(planRootReads, 1);
  assert.equal(resultRootReads, 1);

  // Serialize snapshots once so toggling entries getter cannot bypass verifyKnowledgeQueryHistoryV5.
  let entriesReads = 0;
  const trackedHistory = { ...appended };
  Object.defineProperty(trackedHistory, 'entries', {
    enumerable: true,
    get() {
      entriesReads += 1;
      return entriesReads === 1 ? appended.entries : [];
    },
  });
  const serialized = serializeKnowledgeQueryHistoryV1(trackedHistory);
  assert.equal(entriesReads, 1);
  assert.equal(serialized.byteLength > 0, true);
  verifyKnowledgeQueryHistoryV5(appended);
});

test('query history rejects prototype-stripped exotic built-ins, arguments, and huge sparse entry arrays', () => {
  const baseResult = makeQueryResult();
  const empty = createKnowledgeQueryHistoryV5();

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  Object.assign(strippedError, empty);

  const argsObj = (function () {
    return arguments;
  })();
  Object.assign(argsObj, empty);

  for (const exotic of [
    strippedError,
    argsObj,
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(new Map(), null),
    Object.setPrototypeOf(new WeakRef({}), null),
  ]) {
    assert.throws(() => verifyKnowledgeQueryHistoryV5(exotic));
    assert.throws(() => appendKnowledgeQueryHistoryV5(empty, exotic, 100));
  }

  // Huge sparse entries array fails immediately without looping 10M holes.
  assert.throws(() =>
    verifyKnowledgeQueryHistoryV5({
      ...empty,
      entries: new Array(10_000_000),
    })
  );

  // Mid-loop mutating filters array rejected.
  const mutFilters = [{ field: 'kind', op: '=', value: 'chunk' }];
  Object.defineProperty(mutFilters, 0, {
    enumerable: true,
    get() {
      mutFilters.push({ field: 'x', op: '=', value: 'y' });
      return { field: 'kind', op: '=', value: 'chunk' };
    },
  });
  assert.throws(() =>
    appendKnowledgeQueryHistoryV5(
      empty,
      { ...baseResult, plan: { ...baseResult.plan, filters: mutFilters } },
      100
    )
  );
});
