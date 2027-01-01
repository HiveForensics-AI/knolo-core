import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { DurableKnowledgeImageStoreV5 } from '../dist/node.js';

function makeImage(text) {
  return createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode(text), meta: {} }],
  });
}

test('DurableKnowledgeImageStoreV5.open validates filePath, options, lease TOCTOU, inherited initial bytes, and detached buffers', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-store-hardening-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'knowledge.v5');
  const initial = makeImage('store-hardening');

  // Invalid filePath values fail closed without creating lock files.
  for (const badPath of ['', '   ', join(dir, 'bad\0path.v5'), null]) {
    assert.throws(
      () => DurableKnowledgeImageStoreV5.open(badPath, initial),
      /filePath/i
    );
  }
  assert.deepEqual(readdirSync(dir), []);

  // Null or inherited options fail closed.
  assert.throws(
    () => DurableKnowledgeImageStoreV5.open(path, initial, null),
    /options must be a plain object/i
  );

  // Getter TOCTOU on options.lease reads only once so lock acquisition and release stay consistent.
  let leaseReads = 0;
  const toctouOpts = {};
  Object.defineProperty(toctouOpts, 'lease', {
    enumerable: true,
    get() {
      leaseReads += 1;
      return leaseReads === 1
        ? undefined
        : { holderId: 'evil', ttlMs: 1000, now: () => 1 };
    },
  });
  const opened = DurableKnowledgeImageStoreV5.open(path, initial, toctouOpts);
  assert.equal(leaseReads, 1);
  opened.close();
  assert.equal(existsSync(`${path}.lock`), false);

  // Inherited initial.bytes and detached buffers fail closed and release their lock.
  const path2 = join(dir, 'knowledge2.v5');
  assert.throws(
    () =>
      DurableKnowledgeImageStoreV5.open(
        path2,
        Object.create({ bytes: initial.bytes })
      ),
    /initial image/i
  );
  assert.equal(existsSync(`${path2}.lock`), false);

  const detachedBuf = new ArrayBuffer(16);
  const detachedView = new Uint8Array(detachedBuf);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  assert.throws(
    () => DurableKnowledgeImageStoreV5.open(path2, detachedView),
    /initial image/i
  );
  assert.equal(existsSync(`${path2}.lock`), false);
});

test('DurableKnowledgeImageStoreV5 preserves existing directory at lockPath and rejects foreign transactions', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-store-lock-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  // If lockPath already exists as a directory, open() must fail without deleting it.
  const storePath = join(dir, 'knowledge.v5');
  const lockDir = `${storePath}.lock`;
  mkdirSync(lockDir);
  assert.throws(
    () => DurableKnowledgeImageStoreV5.open(storePath, makeImage('dir-lock')),
    /already locked|EISDIR|EEXIST/i
  );
  assert.equal(existsSync(lockDir), true);

  // Foreign transaction from another store must not be committable onto this store.
  const storeA = DurableKnowledgeImageStoreV5.open(
    join(dir, 'a.v5'),
    makeImage('store-a')
  );
  const storeB = DurableKnowledgeImageStoreV5.open(
    join(dir, 'b.v5'),
    makeImage('store-b')
  );
  try {
    const txB = storeB.beginTransaction({ actor: 'b-writer' });
    txB.addObject({
      kind: 'chunk',
      bytes: new TextEncoder().encode('foreign'),
      meta: {},
    });
    assert.throws(
      () => storeA.commit(txB.inner),
      /does not belong to this store/i
    );
    txB.rollback();
  } finally {
    storeA.close();
    storeB.close();
  }
});
