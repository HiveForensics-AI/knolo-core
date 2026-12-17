import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { KnowledgeSyncReplayCacheV1 } from '../dist/index.js';
import {
  kinds,
  mutate,
  openStore,
  rotation,
} from './fixtures/durable-store.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-store-recovery-'));
  const handles = [];
  const children = [];
  t.after(async () => {
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) {
        const exited = once(child, 'exit');
        child.kill('SIGKILL');
        await exited;
      }
    }
    for (const store of handles) {
      try {
        store.close();
      } catch {}
    }
    rmSync(dir, { recursive: true, force: true });
  });
  return {
    file: join(dir, 'store.v5'),
    children,
    open(kind, options) {
      const store = openStore(kind, join(dir, 'store.v5'), options);
      handles.push(store);
      return store;
    },
  };
}

for (const kind of kinds) {
  for (const publication of ['auto', 'hardlink']) {
    test(
      `V5 ${kind} recovers a terminated process with ${publication} publication only after explicit expiry recovery`,
      { timeout: 15_000 },
      async (t) => {
        const f = fixture(t);
        const child = fork(
          new URL('./fixtures/durable-store.mjs', import.meta.url),
          ['lease-owner', kind, f.file, publication],
          { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] }
        );
        f.children.push(child);
        let stderr = '';
        child.stderr.on('data', (chunk) => {
          stderr += chunk;
        });
        await Promise.race([
          once(child, 'message'),
          once(child, 'exit').then(() => {
            throw new Error(`owner exited before opening: ${stderr}`);
          }),
        ]);
        const before = readFileSync(f.file);
        const exited = once(child, 'exit');
        child.kill('SIGKILL');
        await exited;
        assert.equal(existsSync(`${f.file}.lock`), true);
        assert.throws(
          () =>
            f.open(kind, {
              lease: { ttlMs: 20, now: () => 29, recoverStale: true },
            }),
          /already held|still active/i
        );
        assert.throws(
          () => f.open(kind, { lease: { ttlMs: 20, now: () => 30 } }),
          /expired.*explicit recovery/i
        );
        const recovered = f.open(kind, {
          lease: { ttlMs: 20, now: () => 30, recoverStale: true, publication },
        });
        assert.deepEqual(readFileSync(f.file), before);
        recovered.close();
        assert.equal(existsSync(`${f.file}.lock`), false);
        f.open(kind).close();
      }
    );
  }

  test(`V5 ${kind} renews, fences a former owner, and preserves successor data`, (t) => {
    const f = fixture(t);
    let now = 10;
    const first = f.open(kind, { lease: { ttlMs: 20, now: () => now } });
    now = 20;
    assert.equal(first.renewLease(30).expiresAt, 50);
    now = 49;
    assert.throws(
      () =>
        f.open(kind, {
          lease: { ttlMs: 20, now: () => now, recoverStale: true },
        }),
      /already held|still active/i
    );
    now = 50;
    assert.throws(() => mutate(kind, first), /expired/i);
    const successor = f.open(kind, {
      lease: { ttlMs: 100, now: () => now, recoverStale: true },
    });
    mutate(kind, successor);
    const bytes = readFileSync(f.file);
    const lock = readFileSync(`${f.file}.lock`);
    assert.throws(() => mutate(kind, first), /ownership was lost/i);
    assert.throws(() => first.renewLease(), /ownership was lost/i);
    assert.throws(() => first.close(), /ownership was lost/i);
    assert.deepEqual(readFileSync(f.file), bytes);
    assert.deepEqual(readFileSync(`${f.file}.lock`), lock);
    successor.close();
  });

  test(`V5 ${kind} retains legacy locks and rejects lease renewal without a lease`, (t) => {
    const f = fixture(t);
    const store = f.open(kind);
    assert.equal(readFileSync(`${f.file}.lock`, 'utf8'), `${process.pid}\n`);
    assert.throws(() => store.renewLease(), /no writer lease/i);
    assert.throws(() => f.open(kind), /already locked/i);
    if (kind !== 'index') mutate(kind, store);
    const bytes = readFileSync(f.file);
    store.close();
    store.close();
    const reopened = f.open(kind, { lease: { ttlMs: 100, now: () => 0 } });
    assert.deepEqual(readFileSync(f.file), bytes);
    reopened.close();
  });

  test(`V5 ${kind} releases a newly acquired lease on corrupt data`, (t) => {
    const f = fixture(t);
    f.open(kind).close();
    writeFileSync(f.file, new Uint8Array([0xff]));
    assert.throws(() => f.open(kind, { lease: { ttlMs: 100, now: () => 0 } }));
    assert.equal(existsSync(`${f.file}.lock`), false);
    assert.deepEqual(readdirSync(dirname(f.file)), ['store.v5']);
    assert.deepEqual(readFileSync(f.file), Buffer.from([0xff]));
  });

  test(`V5 ${kind} rejects publication when its lease expires during staging`, (t) => {
    const f = fixture(t);
    let now = 0;
    const store = f.open(kind, { lease: { ttlMs: 20, now: () => now } });
    const before = readFileSync(f.file);
    const original = fs.fsyncSync;
    fs.fsyncSync = (fd) => {
      original(fd);
      now = 20;
    };
    syncBuiltinESMExports();
    try {
      assert.throws(() => mutate(kind, store), /expired/i);
      assert.deepEqual(readFileSync(f.file), before);
      assert.equal(
        readdirSync(dirname(f.file)).some((name) => name.endsWith('.tmp')),
        false
      );
    } finally {
      fs.fsyncSync = original;
      syncBuiltinESMExports();
    }
    store.close();
  });
}

test('V5 keyring rechecks ownership after asynchronous signature verification', async (t) => {
  const f = fixture(t);
  let now = 0;
  const store = f.open('keyring', { lease: { ttlMs: 20, now: () => now } });
  const { record, options } = rotation(store);
  let finish;
  const pending = store.appendRotationAsync(record, {
    ...options,
    verifySignature: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  now = 20;
  const successor = f.open('keyring', {
    lease: { ttlMs: 100, now: () => now, recoverStale: true },
  });
  mutate('keyring', successor);
  const before = readFileSync(f.file);
  finish(true);
  await assert.rejects(pending, /ownership was lost/i);
  assert.deepEqual(readFileSync(f.file), before);
});

test('V5 replay membership reads check expiry without committing state', () => {
  const changes = [];
  const cache = new KnowledgeSyncReplayCacheV1({
    maxEntries: 1,
    onChange: (state) => changes.push(state),
  });
  const first = `sha256-${'1'.repeat(64)}`;
  const next = `sha256-${'2'.repeat(64)}`;
  cache.acceptVerifiedRequest({ requestId: first, expiresAt: 10 }, 0);
  const before = cache.snapshot();
  assert.equal(cache.has(first, 9), true);
  assert.equal(cache.has(first, 10), false);
  assert.deepEqual(cache.snapshot(), before);
  assert.equal(changes.length, 1);
  cache.acceptVerifiedRequest({ requestId: next, expiresAt: 20 }, 10);
  assert.equal(cache.size, 1);
  assert.equal(cache.has(next, 10), true);
  assert.deepEqual(cache.snapshot().entries, [
    { requestId: next, expiresAt: 20 },
  ]);
  assert.equal(changes.length, 2);
});

test('V5 detached replay cache keeps membership reads local and rejects mutations', (t) => {
  const f = fixture(t);
  const store = f.open('replay', { lease: { ttlMs: 100, now: () => 0 } });
  const cache = store.replayCache;
  const expired = `sha256-${'1'.repeat(64)}`;
  const live = `sha256-${'2'.repeat(64)}`;
  const next = `sha256-${'3'.repeat(64)}`;
  cache.acceptVerifiedRequest({ requestId: expired, expiresAt: 10 }, 0);
  cache.acceptVerifiedRequest({ requestId: live, expiresAt: 100 }, 0);
  const detached = cache.snapshot();
  store.close();
  const successor = f.open('replay', { lease: { ttlMs: 100, now: () => 10 } });
  successor.replayCache.acceptVerifiedRequest(
    { requestId: next, expiresAt: 100 },
    10
  );
  const committed = readFileSync(f.file);
  assert.equal(cache.has(expired, 10), false);
  assert.equal(cache.has(live, 10), true);
  assert.equal(cache.has(next, 10), false);
  assert.deepEqual(cache.snapshot(), detached);
  assert.throws(
    () => cache.acceptVerifiedRequest({ requestId: next, expiresAt: 100 }, 10),
    /closed/i
  );
  assert.throws(() => cache.clear(), /closed/i);
  assert.deepEqual(readFileSync(f.file), committed);
  successor.close();
  const reopened = f.open('replay');
  assert.equal(reopened.replayCache.has(next, 10), true);
});
