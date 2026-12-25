import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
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
  input: { task: 'sort' },
  createdAt: 1,
});
const keyring = { version: 1, sequence: 0, keys: [], rotations: [] };

const stores = [
  {
    name: 'V5 durable store',
    open: (path) => DurableKnowledgeImageStoreV5.open(path, image),
  },
  {
    name: 'V5 durable run store',
    open: (path) => DurableKnowledgeRunStoreV5.open(path, run),
  },
  {
    name: 'V5 authority keyring',
    open: (path) => DurableAuthorityKeyringStoreV5.open(path, keyring),
  },
  {
    name: 'V5 durable query index store',
    open: (path) => DurableKnowledgeQueryIndexStoreV5.open(path, image),
  },
  {
    name: 'V5 durable query history store',
    open: (path) => DurableKnowledgeQueryHistoryStoreV5.open(path),
  },
  {
    name: 'V5 durable sync replay store',
    open: (path) => DurableKnowledgeSyncReplayStoreV5.open(path),
  },
];

for (const { name, open } of stores) {
  test(`${name}: an error on a damaged file names the file`, (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'knolo-store-file-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, 'saved.v5');
    open(path).close();
    const saved = readFileSync(path);

    writeFileSync(path, saved.subarray(0, saved.length - 1));
    assert.throws(
      () => open(path),
      (error) =>
        error.message.endsWith(`The ${name} could not be opened from ${path}.`)
    );

    writeFileSync(path, '');
    assert.throws(
      () => open(path),
      (error) =>
        error.message.endsWith(`The file of the ${name} is empty: ${path}.`)
    );

    // The refused file is not changed, and the store opens again with it.
    assert.equal(readFileSync(path).length, 0);
    writeFileSync(path, saved);
    open(path).close();
  });
}

test('a file name that is a word of the error is still named', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-store-file-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'image'), Buffer.alloc(1024));
  const node = new URL('../dist/node.js', import.meta.url).href;
  const { stdout } = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `const { DurableKnowledgeImageStoreV5: Store } = await import(${JSON.stringify(node)});
      try { Store.open('image'); } catch (error) { console.log(error.message); }`,
    ],
    { cwd: dir, encoding: 'utf8' }
  );
  assert.match(
    stdout.trim(),
    /^Invalid V5 image magic\. The V5 durable store could not be opened from (.*[\\/])?image\.$/
  );
});
