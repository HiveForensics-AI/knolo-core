import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  canonicalCbor,
  deserializeKnowledgeSyncReplayStateV1,
  digestDomain,
  KnowledgeSyncReplayCacheV1,
  serializeKnowledgeSyncReplayStateV1,
} from '../dist/index.js';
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

test('a replay store does not test every stored request for built-in types again for each new one', () => {
  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-replay-checks-'));
  const path = join(directory, 'replay.v5');
  const ids = Array.from({ length: 101 }, (_, index) =>
    digestDomain('test', canonicalCbor(index))
  );
  const added = ids.pop();
  const cache = new KnowledgeSyncReplayCacheV1(
    {},
    ids.map((requestId) => ({ requestId, expiresAt: 100 }))
  );
  writeFileSync(path, serializeKnowledgeSyncReplayStateV1(cache.snapshot()));
  // That test of one entry throws about 20 errors, so count one of its probes.
  // Core keeps the methods it probes with from the time it loads, hence the
  // child process with a wrapped one.
  const script = `
    const { valueOf } = Boolean.prototype;
    let checks = 0;
    Boolean.prototype.valueOf = function () {
      checks += 1;
      return Reflect.apply(valueOf, this, []);
    };
    const { DurableKnowledgeSyncReplayStoreV5 } =
      await import(${JSON.stringify(new URL('../dist/node.js', import.meta.url).href)});
    const store = DurableKnowledgeSyncReplayStoreV5.open(${JSON.stringify(path)});
    const open = checks;
    checks = 0;
    store.replayCache.acceptVerifiedRequest(
      { requestId: ${JSON.stringify(added)}, expiresAt: 100 },
      5
    );
    const accept = checks;
    store.close();
    console.log(JSON.stringify({ open, accept }));
  `;
  try {
    const child = spawnSync(
      process.execPath,
      ['--input-type=module', '--eval', script],
      { encoding: 'utf8' }
    );
    assert.equal(child.status, 0, child.stderr);
    const { open, accept } = JSON.parse(child.stdout);
    // Opening a file tests all 100 stored requests, a new request only itself
    // and the state that holds the plain entries of the cache.
    assert.ok(open >= 100, `opening the store tested ${open} objects`);
    assert.ok(accept <= 2, `a new request tested ${accept} objects`);
    // The file holds exactly what the public serializer writes.
    cache.acceptVerifiedRequest({ requestId: added, expiresAt: 100 }, 5);
    assert.deepEqual(
      new Uint8Array(readFileSync(path)),
      serializeKnowledgeSyncReplayStateV1(cache.snapshot())
    );
    assert.equal(persistedIds(path).length, 101);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a replay store checks the values of every entry before it writes them', () => {
  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-replay-values-'));
  const path = join(directory, 'replay.v5');
  try {
    const store = DurableKnowledgeSyncReplayStoreV5.open(path);
    store.replayCache.acceptVerifiedRequest(
      { requestId: FIRST, expiresAt: 100 },
      5
    );
    const before = readFileSync(path);
    const state = store.snapshot();
    // The cache hands its state to the store through this callback.
    for (const next of [
      { ...state, entries: [null] },
      { ...state, entries: [{ requestId: 'x', expiresAt: 100 }] },
      { ...state, entries: [{ requestId: FIRST, expiresAt: -1 }] },
      { ...state, entries: [state.entries[0], state.entries[0]] },
      { ...state, entries: [] },
    ]) {
      assert.throws(
        () => store.replayCache.onChange(next),
        /Malformed|mismatch/
      );
    }
    assert.deepEqual(readFileSync(path), before);
    store.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
