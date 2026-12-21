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
import { DurableKnowledgeSyncReplayStoreV5 } from '../dist/node.js';

const REQ_1 = 'sha256-' + 'a'.repeat(64);

test('DurableKnowledgeSyncReplayStoreV5 rejects invalid filePath without filesystem side effects', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-v5-replay-path-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const invalidPaths = [
    '',
    '   ',
    join(dir, 'bad\0replay.v5'),
    join(dir, 'subdir') + '/',
    join(dir, 'subdir') + '\\',
    '.',
    '..',
    null,
    123,
  ];

  for (const badPath of invalidPaths) {
    assert.throws(
      () => DurableKnowledgeSyncReplayStoreV5.open(badPath),
      /filePath/i
    );
  }
  assert.deepEqual(readdirSync(dir), []);
});

test('DurableKnowledgeSyncReplayStoreV5 validates options, rejects non-plain prototypes, and reads getter once', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-v5-replay-opts-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const storePath = join(dir, 'nested', 'replay.v5');

  // Non-plain options objects (including custom prototypes carrying inherited maxEntries)
  // fail before creating directories or lock files.
  const inherited = Object.create({ maxEntries: 3 });
  for (const badOptions of [null, [], 'invalid', 42, new Date(), inherited]) {
    assert.throws(
      () => DurableKnowledgeSyncReplayStoreV5.open(storePath, badOptions),
      /plain object/i
    );
  }

  // Invalid maxEntries fail before creating directories or lock files.
  for (const badMax of [0, -0, -5, 1.5, NaN, Infinity, '4', null]) {
    assert.throws(
      () =>
        DurableKnowledgeSyncReplayStoreV5.open(storePath, {
          maxEntries: badMax,
        }),
      /positive safe integer/i
    );
  }
  assert.equal(existsSync(join(dir, 'nested')), false);

  // Null-prototype plain objects are accepted.
  const nullProtoOpts = Object.create(null);
  nullProtoOpts.maxEntries = 16;
  const fromNullProto = DurableKnowledgeSyncReplayStoreV5.open(
    storePath,
    nullProtoOpts
  );
  try {
    assert.equal(fromNullProto.snapshot().maxEntries, 16);
  } finally {
    fromNullProto.close();
  }

  // Getter on options.maxEntries is read exactly once (no TOCTOU double-read).
  const getterPath = join(dir, 'getter-replay.v5');
  let reads = 0;
  const optsWithGetter = {};
  Object.defineProperty(optsWithGetter, 'maxEntries', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 8 : 9999;
    },
  });
  const fromGetter = DurableKnowledgeSyncReplayStoreV5.open(
    getterPath,
    optsWithGetter
  );
  try {
    assert.equal(reads, 1);
    assert.equal(fromGetter.snapshot().maxEntries, 8);
    fromGetter.replayCache.acceptVerifiedRequest(
      { requestId: REQ_1, expiresAt: 500 },
      10
    );
  } finally {
    fromGetter.close();
  }

  // Reopening an existing store also reads options.maxEntries only once and checks capacity.
  let reopenReads = 0;
  const reopenOpts = {};
  Object.defineProperty(reopenOpts, 'maxEntries', {
    enumerable: true,
    get() {
      reopenReads += 1;
      return reopenReads === 1 ? 8 : 2;
    },
  });
  const reopened = DurableKnowledgeSyncReplayStoreV5.open(
    getterPath,
    reopenOpts
  );
  try {
    assert.equal(reopenReads, 1);
    assert.equal(reopened.replayCache.has(REQ_1, 20), true);
  } finally {
    reopened.close();
  }

  // Mismatched maxEntries on reopen fails and releases the lock.
  assert.throws(
    () => DurableKnowledgeSyncReplayStoreV5.open(getterPath, { maxEntries: 4 }),
    /capacity mismatch/i
  );
  assert.equal(existsSync(`${getterPath}.lock`), false);
});

test('DurableKnowledgeSyncReplayStoreV5 rejects existing directory as filePath and releases lock', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-v5-replay-dir-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const existingDir = join(dir, 'replay-dir');
  mkdirSync(existingDir);

  assert.throws(
    () => DurableKnowledgeSyncReplayStoreV5.open(existingDir),
    /not a regular file/i
  );
  assert.equal(existsSync(`${existingDir}.lock`), false);
});
