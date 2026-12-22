import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5, createKnowledgeRunV1 } from '../dist/index.js';
import {
  DurableAuthorityKeyringStoreV5,
  DurableKnowledgeImageStoreV5,
  DurableKnowledgeQueryHistoryStoreV5,
  DurableKnowledgeQueryIndexStoreV5,
  DurableKnowledgeRunStoreV5,
  DurableKnowledgeSyncReplayStoreV5,
  DurableKnowledgeWriterLeaseV5,
} from '../dist/node.js';

const image = createKnowledgeImageV5({ objects: [] });

// Keep chdir synchronous and restore the working directory before cleanup.
function withDirectories(run) {
  const cwd = process.cwd();
  const root = mkdtempSync(join(tmpdir(), 'knolo-v5-cwd-'));
  const other = join(root, 'other');
  try {
    mkdirSync(other);
    process.chdir(root);
    run(root, other);
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  }
}

for (const [name, options] of [
  ['legacy lock', {}],
  ['writer lease', { lease: { ttlMs: 10, now: () => 0 } }],
]) {
  test(`V5 image commit and close stay in the opening directory (${name})`, () => {
    withDirectories((root, other) => {
      const store = DurableKnowledgeImageStoreV5.open('data', image, options);
      let committed;
      try {
        process.chdir(other);
        writeFileSync('data', 'other image');
        writeFileSync('data.lock', 'other lock');
        const tx = store.beginTransaction();
        tx.addObject({ kind: 'source', bytes: Uint8Array.of(42), meta: {} });
        committed = tx.commit();
      } finally {
        store.close();
      }
      assert.equal(readFileSync('data', 'utf8'), 'other image');
      assert.equal(readFileSync('data.lock', 'utf8'), 'other lock');
      assert.equal(existsSync(join(root, 'data.lock')), false);
      const reopened = DurableKnowledgeImageStoreV5.open(join(root, 'data'));
      try {
        assert.equal(reopened.stateRoot, committed.stateRoot);
      } finally {
        reopened.close();
      }
    });
  });
}

const run = createKnowledgeRunV1({
  agentId: 'agent',
  imageStateRoot: image.stateRoot,
  input: {},
  createdAt: 1,
});
const keys = { version: 1, sequence: 0, keys: [], rotations: [] };

for (const [name, open] of [
  ['query index', () => DurableKnowledgeQueryIndexStoreV5.open('data', image)],
  ['query history', () => DurableKnowledgeQueryHistoryStoreV5.open('data')],
  ['keyring', () => DurableAuthorityKeyringStoreV5.open('data', keys)],
  ['run', () => DurableKnowledgeRunStoreV5.open('data', run)],
]) {
  test(`V5 ${name} closes only its own lock after chdir`, () => {
    withDirectories((root, other) => {
      const store = open();
      process.chdir(other);
      writeFileSync('data.lock', 'other lock');
      store.close();
      assert.equal(existsSync(join(root, 'data.lock')), false);
      assert.equal(readFileSync('data.lock', 'utf8'), 'other lock');
    });
  });
}

test('the V5 replay callback persists to the file opened before chdir', () => {
  withDirectories((root, other) => {
    const store = DurableKnowledgeSyncReplayStoreV5.open('data');
    const requestId = 'sha256-' + '3'.repeat(64);
    process.chdir(other);
    try {
      store.replayCache.acceptVerifiedRequest({ requestId, expiresAt: 40 }, 5);
    } finally {
      store.close();
    }
    assert.deepEqual(readdirSync(other), []);
    const reopened = DurableKnowledgeSyncReplayStoreV5.open(join(root, 'data'));
    try {
      assert.equal(reopened.replayCache.has(requestId, 10), true);
    } finally {
      reopened.close();
    }
  });
});

test('a standalone V5 lease can renew and release after chdir', () => {
  withDirectories((root, other) => {
    const lease = DurableKnowledgeWriterLeaseV5.acquire('writer.lock', {
      ttlMs: 10,
      now: () => 1,
      publication: 'hardlink',
    });
    try {
      process.chdir(other);
      assert.ok(isAbsolute(lease.leasePath));
      lease.renew(20);
      const record = readFileSync(join(root, 'writer.lock'), 'utf8');
      assert.equal(JSON.parse(record).expiresAt, 21);
    } finally {
      lease.release();
    }
    assert.deepEqual(readdirSync(root), ['other']);
  });
});

test(
  'POSIX store paths keep the filesystem meaning of a symlink followed by ..',
  { skip: process.platform === 'win32' },
  () => {
    withDirectories((root, other) => {
      mkdirSync(join(other, 'child'));
      symlinkSync(join(other, 'child'), 'alias');
      const store = DurableKnowledgeImageStoreV5.open('alias/../data', image);
      process.chdir(other);
      store.close();
      assert.equal(existsSync(join(root, 'data')), false);
      assert.deepEqual(readFileSync('data'), Buffer.from(image.bytes));
      assert.equal(existsSync('data.lock'), false);
    });
  }
);

test('anchoring does not turn invalid store paths into usable names', () => {
  withDirectories((root) => {
    for (const invalid of ['', '   ', '.', '..', 'dir/', 'a\0b']) {
      assert.throws(() => DurableKnowledgeRunStoreV5.open(invalid, run), /filePath/);
      assert.throws(() => DurableAuthorityKeyringStoreV5.open(invalid, keys), /filePath/);
      assert.throws(() => DurableKnowledgeSyncReplayStoreV5.open(invalid), /filePath/);
    }
    assert.deepEqual(readdirSync(root), ['other']);
  });
});
