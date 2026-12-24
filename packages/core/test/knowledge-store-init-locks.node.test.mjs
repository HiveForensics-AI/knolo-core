import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  createKnowledgeQueryIndexV5,
  createKnowledgeRunV1,
  queryKnowledgeImageV5,
} from '../dist/index.js';
import {
  DurableAuthorityKeyringStoreV5,
  DurableKnowledgeImageStoreV5,
  DurableKnowledgeQueryHistoryStoreV5,
  DurableKnowledgeQueryIndexStoreV5,
  DurableKnowledgeRunStoreV5,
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

const nextImage = createKnowledgeImageV5({
  baseImage: image,
  objects: [{ kind: 'chunk', bytes: Uint8Array.of(1), meta: {} }],
});
const rootKey = {
  version: 1,
  principal: 'root',
  keyId: 'root-1',
  algorithm: 'test',
  publicKey: Uint8Array.of(1),
  notBefore: 0,
};
const commitChunk = (store) =>
  store
    .beginTransaction()
    .addObject({ kind: 'chunk', bytes: Uint8Array.of(1), meta: {} })
    .commit();

for (const { name, open, write } of [
  {
    name: 'image',
    open: (path) => DurableKnowledgeImageStoreV5.open(path, image),
    write: commitChunk,
  },
  {
    name: 'leased image',
    open: (path) =>
      DurableKnowledgeImageStoreV5.open(path, image, {
        lease: { ttlMs: 60_000 },
      }),
    write: commitChunk,
  },
  {
    name: 'run',
    open: (path) =>
      DurableKnowledgeRunStoreV5.open(
        path,
        createKnowledgeRunV1({
          agentId: 'agent-a',
          imageStateRoot: image.stateRoot,
          input: {},
          createdAt: 10,
        })
      ),
    write: (store) => store.start(11),
  },
  {
    name: 'query index',
    open: (path) => DurableKnowledgeQueryIndexStoreV5.open(path, image),
    write: (store) => store.refresh(nextImage),
  },
  {
    name: 'query history',
    open: (path) => DurableKnowledgeQueryHistoryStoreV5.open(path),
    write: (store) => store.append(queryKnowledgeImageV5(image, 'FROM *'), 1),
  },
  {
    name: 'sync replay',
    open: (path) => DurableKnowledgeSyncReplayStoreV5.open(path),
    write: (store) =>
      store.replayCache.acceptVerifiedRequest(
        { requestId: image.stateRoot, expiresAt: 100 },
        5
      ),
  },
  {
    name: 'authority keyring',
    open: (path) =>
      DurableAuthorityKeyringStoreV5.open(path, {
        version: 1,
        sequence: 0,
        keys: [rootKey],
        rotations: [],
      }),
    write: (store) =>
      store.appendRotation(
        {
          version: 1,
          kind: 'key-rotation',
          issuer: 'root',
          issuerKeyId: 'root-1',
          principal: 'root',
          keyId: 'root-2',
          algorithm: 'test',
          publicKey: Uint8Array.of(2),
          notBefore: 5,
          issuedAt: 5,
          expiresAt: 100,
          signature: Uint8Array.of(3),
        },
        {
          now: 5,
          resolveKey: () => rootKey.publicKey,
          verifySignature: () => true,
        }
      ),
  },
]) {
  test(`V5 ${name} store keeps its file when the process changes directory`, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'knolo-store-chdir-'));
    const start = process.cwd();
    const opened = [];
    t.after(() => {
      process.chdir(start);
      for (const store of opened) store.close();
      rmSync(dir, { recursive: true, force: true });
    });
    const files = ['a', 'b'].map((folder) => join(dir, folder, 'store.v5'));
    for (const folder of ['a', 'b']) {
      mkdirSync(join(dir, folder));
      process.chdir(join(dir, folder));
      opened.push(open('./store.v5'));
    }
    const [a, b] = files.map((file) => readFileSync(file));

    // The process is in folder b, but this store was opened in folder a.
    write(opened[0]);
    assert.notDeepEqual(readFileSync(files[0]), a);
    assert.deepEqual(readFileSync(files[1]), b);

    opened.shift().close();
    assert.equal(existsSync(`${files[0]}.lock`), false);
    assert.equal(existsSync(`${files[1]}.lock`), true);
    assert.throws(() => open(files[1]), /already (?:locked|held)/);
  });
}

test(
  'V5 stores follow a link in front of .. in a relative path',
  { skip: process.platform === 'win32' && 'Windows drops link/.. itself' },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'knolo-store-link-'));
    const start = process.cwd();
    t.after(() => {
      process.chdir(start);
      rmSync(dir, { recursive: true, force: true });
    });
    mkdirSync(join(dir, 'releases', '42'), { recursive: true });
    mkdirSync(join(dir, 'app'));
    symlinkSync(join(dir, 'releases', '42'), join(dir, 'app', 'current'));
    process.chdir(join(dir, 'app'));
    DurableKnowledgeImageStoreV5.open('current/../store.v5', image).close();
    assert.equal(existsSync(join(dir, 'releases', 'store.v5')), true);
    assert.equal(existsSync(join(dir, 'app', 'store.v5')), false);
  }
);
