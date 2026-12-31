import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from 'node:fs';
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
} from '../dist/node.js';

test('DurableKnowledgeQueryIndexStoreV5 and DurableKnowledgeQueryHistoryStoreV5 reject invalid filePath without side effects', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-query-stores-path-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const image = createKnowledgeImageV5({ objects: [] });

  const badPaths = [
    '',
    '   ',
    join(dir, 'bad\0file.v5'),
    join(dir, 'sub') + '/',
    join(dir, 'sub') + '\\',
    '.',
    '..',
    null,
    42,
  ];

  for (const badPath of badPaths) {
    assert.throws(
      () => DurableKnowledgeQueryIndexStoreV5.open(badPath, image),
      /filePath/i
    );
    assert.throws(
      () => DurableKnowledgeQueryHistoryStoreV5.open(badPath),
      /filePath/i
    );
  }
  assert.deepEqual(readdirSync(dir), []);
});

test('DurableKnowledgeQueryIndexStoreV5 and DurableKnowledgeQueryHistoryStoreV5 reject existing directories and release locks', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-query-stores-dir-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const image = createKnowledgeImageV5({ objects: [] });
  const existingDir = join(dir, 'existing-dir');
  mkdirSync(existingDir);

  assert.throws(
    () => DurableKnowledgeQueryIndexStoreV5.open(existingDir, image),
    /not a regular file/i
  );
  assert.equal(existsSync(`${existingDir}.lock`), false);

  assert.throws(
    () => DurableKnowledgeQueryHistoryStoreV5.open(existingDir),
    /not a regular file/i
  );
  assert.equal(existsSync(`${existingDir}.lock`), false);
});

test('DurableKnowledgeQueryIndexStoreV5 rejects spoofed image objects and isolates caller initial mutations', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-query-stores-spoof-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const image = createKnowledgeImageV5({ objects: [] });
  const filePath = join(dir, 'index.v5');

  // Spoofed object with inherited stateRoot/objects must not bypass verification.
  const spoofed = Object.create({
    stateRoot: image.stateRoot,
    objects: [],
  });
  assert.throws(() =>
    DurableKnowledgeQueryIndexStoreV5.open(filePath, spoofed)
  );

  // Mutating caller-provided initial index/history after open does not corrupt store state.
  const initialIndex = createKnowledgeQueryIndexV5(image);
  const indexStore = DurableKnowledgeQueryIndexStoreV5.open(
    filePath,
    image,
    initialIndex
  );
  try {
    initialIndex.stateRoot = 'sha256-' + '0'.repeat(64);
    assert.equal(indexStore.snapshot().stateRoot, image.stateRoot);
  } finally {
    indexStore.close();
  }

  const histPath = join(dir, 'history.v5');
  const initialHist = createKnowledgeQueryHistoryV5();
  const histStore = DurableKnowledgeQueryHistoryStoreV5.open(
    histPath,
    initialHist
  );
  try {
    initialHist.entries.push({ bogus: true });
    assert.deepEqual(histStore.snapshot().entries, []);
  } finally {
    histStore.close();
  }
});
