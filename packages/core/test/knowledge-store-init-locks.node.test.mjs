import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  createKnowledgeQueryIndexV5,
} from '../dist/index.js';
import {
  DurableKnowledgeQueryHistoryStoreV5,
  DurableKnowledgeQueryIndexStoreV5,
  DurableKnowledgeSyncReplayStoreV5,
} from '../dist/node.js';

const image = createKnowledgeImageV5({ objects: [] });

for (const { name, open, invalid, error } of [
  {
    name: 'query index',
    open: (path, initial) =>
      DurableKnowledgeQueryIndexStoreV5.open(path, image, initial),
    invalid: {
      ...createKnowledgeQueryIndexV5(image),
      indexRoot: image.stateRoot,
    },
    error: /query index root mismatch/,
  },
  {
    name: 'query history',
    open: DurableKnowledgeQueryHistoryStoreV5.open,
    invalid: {
      ...createKnowledgeQueryHistoryV5(),
      historyRoot: image.stateRoot,
    },
    error: /query history root mismatch/,
  },
  {
    name: 'sync replay',
    open: DurableKnowledgeSyncReplayStoreV5.open,
    invalid: { maxEntries: 0 },
    error: /capacity must be a positive safe integer/,
  },
]) {
  test(`V5 ${name} releases the lock after rejected initialization`, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'knolo-store-init-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, 'store.v5');

    assert.throws(() => open(path, invalid), error);
    assert.deepEqual(readdirSync(dir), []);

    const store = open(path);
    try {
      assert.throws(() => open(path), /already locked/);
    } finally {
      store.close();
    }
    open(path).close();
  });
}
