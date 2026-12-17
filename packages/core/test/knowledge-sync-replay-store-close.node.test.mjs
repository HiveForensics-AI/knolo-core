import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { deserializeKnowledgeSyncReplayStateV1 } from '../dist/index.js';
import { DurableKnowledgeSyncReplayStoreV5 } from '../dist/node.js';

const FIRST = 'sha256-' + '1'.repeat(64);
const SECOND = 'sha256-' + '2'.repeat(64);

function persistedIds(path) {
  return deserializeKnowledgeSyncReplayStateV1(
    new Uint8Array(readFileSync(path))
  ).entries.map((entry) => entry.requestId);
}

test('a closed replay store no longer persists its cache', () => {
  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-replay-close-'));
  const path = join(directory, 'replay.v5');
  try {
    const closed = DurableKnowledgeSyncReplayStoreV5.open(path);
    const staleCache = closed.replayCache;
    closed.close();

    // A successor now holds the lock and admits a request.
    const successor = DurableKnowledgeSyncReplayStoreV5.open(path);
    successor.replayCache.acceptVerifiedRequest(
      { requestId: SECOND, expiresAt: 100 },
      5
    );
    assert.deepEqual(persistedIds(path), [SECOND]);

    // The old owner's cache must not write the file it no longer locks.
    assert.throws(
      () =>
        staleCache.acceptVerifiedRequest(
          { requestId: FIRST, expiresAt: 100 },
          6
        ),
      /closed/i
    );
    assert.throws(() => staleCache.clear(), /closed/i);
    assert.equal(staleCache.size, 0);
    assert.deepEqual(persistedIds(path), [SECOND]);
    successor.close();

    // The successor's admission survives, so the request is still a replay.
    const reopened = DurableKnowledgeSyncReplayStoreV5.open(path);
    assert.equal(reopened.replayCache.has(SECOND, 10), true);
    reopened.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('an open replay store still persists admitted requests', () => {
  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-replay-open-'));
  const path = join(directory, 'replay.v5');
  try {
    const store = DurableKnowledgeSyncReplayStoreV5.open(path, {
      maxEntries: 4,
    });
    store.replayCache.acceptVerifiedRequest(
      { requestId: FIRST, expiresAt: 100 },
      5
    );
    assert.deepEqual(persistedIds(path), [FIRST]);
    store.close();
    store.close();
    const reopened = DurableKnowledgeSyncReplayStoreV5.open(path);
    assert.equal(reopened.replayCache.has(FIRST, 10), true);
    reopened.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
