import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  appendKnowledgeQueryHistoryBatchV5,
  appendKnowledgeQueryHistoryV5,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
} from '../dist/index.js';
import { DurableKnowledgeQueryHistoryStoreV5 } from '../dist/node.js';

function result(text) {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'source', bytes: new TextEncoder().encode(text), meta: {} },
    ],
  });
  return queryKnowledgeImageV5(
    image,
    'FROM source WHERE kind = "source" LIMIT 10'
  );
}

function historyStore(t) {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-query-batch-'));
  const path = join(dir, 'history.v5');
  const store = DurableKnowledgeQueryHistoryStoreV5.open(path);
  t.after(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { path, store };
}

test('a page preserves scalar bytes, sequence and caller order across equal times', (t) => {
  const { path, store } = historyStore(t);
  const initial = store.append(result('first'), 41);
  const page = [
    { result: result('second'), at: 41 },
    { result: result('third'), at: 41 },
    { result: result('fourth'), at: 42 },
  ];
  const expected = page.reduce(
    (history, row) =>
      appendKnowledgeQueryHistoryV5(history, row.result, row.at),
    initial
  );
  const memory = appendKnowledgeQueryHistoryBatchV5(initial, page);
  assert.equal(initial.entries.length, 1);
  assert.deepEqual(memory, expected);
  const committed = store.appendBatch(page);
  assert.deepEqual(
    committed.entries.map((e) => e.sequence),
    [1, 2, 3, 4]
  );
  assert.deepEqual(
    committed.entries.slice(1).map((e) => e.stateRoot),
    page.map((row) => row.result.stateRoot)
  );
  assert.equal(store.historyRoot, expected.historyRoot);
  assert.deepEqual(
    new Uint8Array(readFileSync(path)),
    serializeKnowledgeQueryHistoryV1(expected)
  );
  store.close();
  const reopened = DurableKnowledgeQueryHistoryStoreV5.open(path);
  try {
    assert.deepEqual(reopened.snapshot(), committed);
    assert.equal(reopened.append(result('next'), 43).entries.length, 5);
  } finally {
    reopened.close();
  }
});

test('a bad timestamp or incomplete page cannot commit a prefix', (t) => {
  const { path, store } = historyStore(t);
  const start = store.append(result('start'), 10);
  const bytes = readFileSync(path);
  const row = { result: result('next'), at: 11 };
  const pageHandle = Proxy.revocable([], {});
  pageHandle.revoke();
  assert.throws(
    () => appendKnowledgeQueryHistoryBatchV5(start, pageHandle.proxy),
    /Malformed V5 query history batch/
  );
  for (const page of [
    pageHandle.proxy,
    [{ ...row, at: 9 }],
    [row, { ...row, at: 10 }, row],
    [row, { ...row, at: 11.5 }],
    [row, { at: 12 }],
    [row, { result: {}, at: 12 }],
    [row, , row],
    null,
  ]) {
    assert.throws(() => store.appendBatch(page), /V5 query/);
    assert.deepEqual(store.snapshot(), start);
    assert.deepEqual(readFileSync(path), bytes);
  }
  assert.equal(store.appendBatch([row]).entries[1].sequence, 2);
});

test('mutating an input or returned plan leaves the stored page unchanged', (t) => {
  const { store } = historyStore(t);
  const query = result('a');
  const snapshot = store.appendBatch([{ result: query, at: 1 }]);
  const before = store.snapshot();
  query.plan.filters.length = 0;
  assert.deepEqual(snapshot, before);
  snapshot.entries[0].plan.filters.length = 0;
  assert.deepEqual(store.snapshot(), before);
  verifyKnowledgeQueryHistoryV5(
    store.appendBatch([{ result: result('b'), at: 2 }])
  );
});

test('empty pages return a snapshot without rewriting the file and respect close', (t) => {
  const { path, store } = historyStore(t);
  const initial = createKnowledgeQueryHistoryV5();
  assert.deepEqual(appendKnowledgeQueryHistoryBatchV5(initial, []), initial);
  utimesSync(path, 1, 1);
  const touched = statSync(path).mtimeMs;
  assert.deepEqual(store.appendBatch([]), initial);
  assert.equal(statSync(path).mtimeMs, touched);
  store.close();
  assert.throws(() => store.appendBatch([]), /closed/);
});

test('failed publication keeps the in-memory snapshot and permits a retry', (t) => {
  const { path, store } = historyStore(t);
  const start = store.append(result('start'), 0);
  const page = [{ result: result('next'), at: 1 }];
  const backup = path + '.bak';
  renameSync(path, backup);
  mkdirSync(path);
  assert.throws(() => store.appendBatch(page));
  assert.deepEqual(store.snapshot(), start);
  rmSync(path, { recursive: true });
  renameSync(backup, path);
  assert.equal(store.appendBatch(page).entries.length, 2);
});
