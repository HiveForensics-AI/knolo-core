import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5, createKnowledgeRunV1 } from '../dist/index.js';
import {
  DurableAuthorityKeyringStoreV5,
  DurableKnowledgeImageStoreV5,
  DurableKnowledgeQueryHistoryStoreV5,
  DurableKnowledgeQueryIndexStoreV5,
  DurableKnowledgeRunStoreV5,
  DurableKnowledgeSyncReplayStoreV5,
} from '../dist/node.js';

const image = createKnowledgeImageV5({ objects: [] });
const run = createKnowledgeRunV1({
  agentId: 'agent',
  imageStateRoot: image.stateRoot,
  input: {},
  createdAt: 0,
});
const keyring = {
  version: 1,
  sequence: 0,
  keys: [
    {
      version: 1,
      principal: 'root',
      keyId: 'root-1',
      algorithm: 'Ed25519',
      publicKey: new Uint8Array(32).fill(1),
      notBefore: 0,
    },
  ],
  rotations: [],
};

for (const [name, open] of [
  ['image', (path) => DurableKnowledgeImageStoreV5.open(path, image)],
  ['run', (path) => DurableKnowledgeRunStoreV5.open(path, run)],
  ['keyring', (path) => DurableAuthorityKeyringStoreV5.open(path, keyring)],
  ['index', (path) => DurableKnowledgeQueryIndexStoreV5.open(path, image)],
  ['history', (path) => DurableKnowledgeQueryHistoryStoreV5.open(path)],
  ['sync replay', (path) => DurableKnowledgeSyncReplayStoreV5.open(path)],
]) {
  test(`a locked V5 ${name} store names its lock file`, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'knolo-store-locked-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, 'store.v5');
    const store = open(path);
    try {
      assert.throws(
        () => open(path),
        (error) =>
          error.message.includes(`already locked: ${path}. `) &&
          error.message.includes(` ${path}.lock `)
      );
      assert.equal(readFileSync(`${path}.lock`, 'utf8'), `${process.pid}\n`);
    } finally {
      store.close();
    }
  });
}

test('a V5 store opens again after a crash once the named lock file is deleted', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-store-crash-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'history.v5');
  const crash = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `const { DurableKnowledgeQueryHistoryStoreV5 } =
        await import(${JSON.stringify(new URL('../dist/node.js', import.meta.url).href)});
      DurableKnowledgeQueryHistoryStoreV5.open(${JSON.stringify(path)});
      process.exit(7);`,
    ],
    { encoding: 'utf8' }
  );
  assert.equal(crash.status, 7, crash.stderr);

  let lockPath;
  assert.throws(
    () => DurableKnowledgeQueryHistoryStoreV5.open(path),
    (error) => {
      lockPath = /The lock file (.+\.lock) names/.exec(error.message)?.[1];
      return lockPath !== undefined;
    }
  );
  assert.equal(readFileSync(lockPath, 'utf8'), `${crash.pid}\n`);
  rmSync(lockPath);
  DurableKnowledgeQueryHistoryStoreV5.open(path).close();
});
