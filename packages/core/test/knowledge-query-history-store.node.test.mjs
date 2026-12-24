import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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

test('Node V5 query history store verifies the stored entries once per append, for the copy it returns', () => {
  const file = temp('history-checks');
  // Every verified entry hashes its domain name, so count those. Core keeps its
  // encoder from the time it loads, hence the child process with a wrapped one.
  const script = `
    const { encode } = TextEncoder.prototype;
    let hashed = 0;
    TextEncoder.prototype.encode = function (text) {
      if (String(text).startsWith('knolo:query-history-entry:')) hashed += 1;
      return Reflect.apply(encode, this, [text]);
    };
    const count = (work) => {
      hashed = 0;
      work();
      return hashed;
    };
    const { createKnowledgeImageV5, queryKnowledgeImageV5 } =
      await import(${JSON.stringify(new URL('../dist/index.js', import.meta.url).href)});
    const { DurableKnowledgeQueryHistoryStoreV5 } =
      await import(${JSON.stringify(new URL('../dist/node.js', import.meta.url).href)});
    const path = ${JSON.stringify(file.path)};
    const image = createKnowledgeImageV5({
      objects: [
        { kind: 'source', bytes: new TextEncoder().encode('one'), meta: {} },
      ],
    });
    const result = queryKnowledgeImageV5(image, 'FROM source LIMIT 10');
    const store = DurableKnowledgeQueryHistoryStoreV5.open(path);
    for (let at = 0; at < 40; at += 1) store.append(result, at);
    const append = count(() => store.append(result, 40));
    store.close();
    const reopen = count(() => DurableKnowledgeQueryHistoryStoreV5.open(path).close());
    console.log(JSON.stringify({ append, reopen }));
  `;
  try {
    const child = spawnSync(
      process.execPath,
      ['--input-type=module', '--eval', script],
      { encoding: 'utf8' }
    );
    assert.equal(child.status, 0, child.stderr);
    const { append, reopen } = JSON.parse(child.stdout);
    // Opening a file verifies all 41 entries.
    assert.ok(reopen >= 41, `opening the store hashed ${reopen} entries`);
    // An append makes one entry and checks it, and the copy it returns is verified
    // in full. It used to verify all entries five times.
    assert.ok(append >= 41, `the returned copy hashed ${append} entries`);
    assert.ok(append <= 41 + 3, `one append hashed ${append} entries`);
  } finally {
    rmSync(file.directory, { recursive: true, force: true });
  }
});
