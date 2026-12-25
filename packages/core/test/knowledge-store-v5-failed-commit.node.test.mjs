import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { DurableKnowledgeImageStoreV5 } from '../dist/node.js';

const bytes = new TextEncoder().encode('text');
const good = { kind: 'chunk', bytes, meta: { page: 1 } };
const refused = { kind: 'chunk', bytes, meta: { score: 0.5 } };

function storePath(t) {
  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-failed-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return join(directory, 'knowledge.v5');
}

const lease = { ownerId: 'importer', now: () => 1_000, ttlMs: 60_000 };

for (const [name, options] of [
  ['lock file', {}],
  ['writer lease', { lease }],
]) {
  test(`close() after a failed commit keeps its error and frees the store (${name})`, (t) => {
    const path = storePath(t);
    const initial = createKnowledgeImageV5({ objects: [good] });
    assert.throws(() => {
      const store = DurableKnowledgeImageStoreV5.open(path, initial, options);
      try {
        store.beginTransaction().addObject(refused).commit();
      } finally {
        store.close();
      }
    }, /safe integers/);
    assert.equal(existsSync(`${path}.lock`), false);

    const reopened = DurableKnowledgeImageStoreV5.open(
      path,
      undefined,
      options
    );
    assert.equal(reopened.snapshot().commitDigest, initial.commitDigest);
    reopened
      .beginTransaction()
      .addObject({ ...good, meta: {} })
      .commit();
    reopened.close();
  });
}

test('close() after addObject() threw keeps that error too', (t) => {
  const path = storePath(t);
  const own = new Error('cannot read the document');
  const unreadable = {
    get kind() {
      throw own;
    },
  };
  for (const add of [
    (tx) => tx.addObject(unreadable),
    (tx) => tx.addObjects([good, unreadable]),
  ]) {
    const store = DurableKnowledgeImageStoreV5.open(
      path,
      createKnowledgeImageV5({ objects: [good] })
    );
    assert.throws(
      () => {
        try {
          add(store.beginTransaction());
        } finally {
          store.close();
        }
      },
      (error) => error === own
    );
    assert.equal(existsSync(`${path}.lock`), false);
  }
});

test('close() still refuses a transaction that nobody committed', (t) => {
  const store = DurableKnowledgeImageStoreV5.open(
    storePath(t),
    createKnowledgeImageV5({ objects: [good] })
  );
  const tx = store.beginTransaction().addObject(refused);
  const active = /^Error: Cannot close .* Call commit\(\) or rollback\(\)/;
  assert.throws(() => store.close(), active);
  assert.throws(() => tx.commit(), /safe integers/);
  assert.throws(
    () => store.beginTransaction(),
    /already active\. Call commit\(\) or rollback\(\) on it first/
  );
  // Work that is added after the failure is new work.
  tx.addObject(good);
  assert.throws(() => store.close(), active);
  tx.rollback();
  store
    .beginTransaction()
    .addObject({ ...good, meta: {} })
    .commit();
  store.close();
});

test('close() still refuses while commit() runs, also after a failed one', (t) => {
  const path = storePath(t);
  const store = DurableKnowledgeImageStoreV5.open(
    path,
    createKnowledgeImageV5({ objects: [good] })
  );
  const refusals = [];
  let score = 0.5;
  const nested = {
    get score() {
      try {
        store.close();
      } catch (error) {
        refusals.push(error.message);
      }
      return score;
    },
  };
  const tx = store.beginTransaction().addObject({ ...good, meta: { nested } });
  assert.throws(() => tx.commit(), /safe integers/);
  score = 1;
  tx.commit();
  assert.ok(refusals.length >= 2);
  for (const message of refusals) assert.match(message, /^Cannot close /);
  assert.equal(existsSync(`${path}.lock`), true);
  store.close();
});
