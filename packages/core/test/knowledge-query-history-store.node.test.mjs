import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  appendKnowledgeQueryHistoryV5,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  digestDomain,
  queryKnowledgeImageV5,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
} from '../dist/index.js';
import { DurableKnowledgeQueryHistoryStoreV5 } from '../dist/node.js';

function temp(name) {
  const directory = mkdtempSync(join(tmpdir(), `knolo-v5-${name}-`));
  return { directory, path: join(directory, `${name}.v5`) };
}

test('Node V5 query history store appends exactly what the pure functions do', () => {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('one'), meta: { n: 1 } },
    ],
  });
  const queries = [
    'FROM chunk WHERE meta.n = 1 LIMIT 10',
    'FROM chunk JOIN source ON meta.n = meta.n ORDER BY meta.n DESC LIMIT 5',
    {
      version: 1,
      source: 'knowledge-image-v5',
      kind: null,
      filters: [],
      search: null,
      limit: 3,
      textQuery: {
        mode: 'any',
        rank: 'relevance',
        terms: [{ phrase: true, text: 'one' }],
      },
    },
  ];
  const file = temp('history-append');
  try {
    const store = DurableKnowledgeQueryHistoryStoreV5.open(file.path);
    let expected = createKnowledgeQueryHistoryV5();
    queries.forEach((query, index) => {
      const result = structuredClone(queryKnowledgeImageV5(image, query));
      expected = appendKnowledgeQueryHistoryV5(
        expected,
        structuredClone(result),
        index
      );
      const returned = store.append(result, index);
      assert.deepEqual(returned, expected);
      assert.deepEqual(
        new Uint8Array(readFileSync(file.path)),
        serializeKnowledgeQueryHistoryV1(expected)
      );
      // Neither the caller's result nor a returned history is part of the store.
      result.plan.limit = 999;
      returned.entries[0].plan.limit = 999;
      returned.entries.length = 0;
      assert.deepEqual(store.snapshot(), expected);
    });
    const last = queryKnowledgeImageV5(image, queries[0]);
    assert.throws(() => store.append(last, 0), /time cannot move backwards/);
    assert.throws(
      () => store.append({ ...last, planRoot: last.resultRoot }, 9),
      /plan root mismatch/
    );
    assert.throws(
      () => store.append({ ...last, plan: { ...last.plan, limit: 0 } }, 9),
      /Malformed V5 query history plan/
    );
    const plan = { ...last.plan, note: 'not a plan field' };
    const planRoot = digestDomain('query-plan', canonicalCbor(plan));
    assert.throws(
      () => store.append({ ...last, plan, planRoot }, 9),
      /plan root mismatch/
    );
    // A value that changes between two reads never reaches the file.
    for (let reads = 1; reads <= 6; reads += 1) {
      const changing = structuredClone(last);
      const limits = Array(reads).fill(changing.plan.limit);
      Object.defineProperty(changing.plan, 'limit', {
        enumerable: true,
        get: () => limits.pop() ?? 20,
      });
      try {
        expected = store.append(changing, 9);
      } catch (error) {
        assert.match(error.message, /root mismatch/);
      }
      verifyKnowledgeQueryHistoryV5(store.snapshot());
    }
    assert.deepEqual(store.snapshot(), expected);
    store.close();
    const reopened = DurableKnowledgeQueryHistoryStoreV5.open(file.path);
    assert.deepEqual(reopened.snapshot(), expected);
    assert.equal(reopened.historyRoot, expected.historyRoot);
    reopened.close();
  } finally {
    rmSync(file.directory, { recursive: true, force: true });
  }
});

test('Node V5 query history store does not verify every stored entry again for each append', () => {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'source', bytes: new TextEncoder().encode('one'), meta: {} },
    ],
  });
  const result = queryKnowledgeImageV5(image, 'FROM source LIMIT 10');
  const { plan, planRoot, resultRoot, stateRoot } = result;
  const entries = Array.from({ length: 2_000 }, (_, index) => {
    const body = {
      at: index,
      plan,
      planRoot,
      resultRoot,
      sequence: index + 1,
      stateRoot,
      version: 1,
    };
    return {
      ...body,
      entryRoot: digestDomain('query-history-entry', canonicalCbor(body)),
    };
  });
  const initial = {
    version: 1,
    entries,
    historyRoot: digestDomain(
      'query-history',
      canonicalCbor({ entries, version: 1 })
    ),
  };
  const fastest = (work) =>
    Math.min(
      ...[0, 1, 2].map((round) => {
        const start = performance.now();
        work(round);
        return performance.now() - start;
      })
    );
  const file = temp('history-speed');
  try {
    const store = DurableKnowledgeQueryHistoryStoreV5.open(file.path, initial);
    const verifyMs = fastest(() => verifyKnowledgeQueryHistoryV5(initial));
    const appendMs = fastest((round) =>
      store.append(result, entries.length + round)
    );
    store.close();
    // One append used to verify the whole history five times.
    assert.ok(
      appendMs < verifyMs * 3,
      `append took ${appendMs.toFixed(0)} ms, one verification ${verifyMs.toFixed(0)} ms`
    );
  } finally {
    rmSync(file.directory, { recursive: true, force: true });
  }
});
