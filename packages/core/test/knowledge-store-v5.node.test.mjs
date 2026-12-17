import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  digestDomain,
  inspectKnowledgeImageV5,
  planKnowledgeSyncMergeV5,
} from '../dist/index.js';
import { DurableKnowledgeImageStoreV5 } from '../dist/node.js';

function temporaryStorePath() {
  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-store-'));
  return { directory, path: join(directory, 'knowledge.v5') };
}

test('Node durable V5 store persists commits and reopens the verified image', () => {
  const { directory, path } = temporaryStorePath();
  try {
    const initial = createKnowledgeImageV5({
      objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('hello'), meta: { version: 1 } }],
    });
    const store = DurableKnowledgeImageStoreV5.open(path, initial);
    const tx = store.beginTransaction({ actor: 'disk-writer' });
    tx.addObject({ kind: 'source', bytes: new TextEncoder().encode('alpha'), meta: {} });
    const committed = tx.commit();

    assert.deepEqual([...readFileSync(path)], [...committed.bytes]);
    assert.throws(() => DurableKnowledgeImageStoreV5.open(path), /locked/i);

    store.close();
    const reopened = DurableKnowledgeImageStoreV5.open(path);
    assert.equal(reopened.stateRoot, committed.stateRoot);
    assert.deepEqual([...reopened.snapshot().bytes], [...committed.bytes]);
    reopened.close();
    assert.equal(readdirSync(directory).some((entry) => entry.endsWith('.tmp')), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Node durable V5 store creates and updates a long image filename', (t) => {
  const { directory } = temporaryStorePath();
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  // Both the 243-byte name and its .lock sibling fit a 255-byte component.
  const name = `${'k'.repeat(240)}.v5`;
  const path = join(directory, name);
  const initial = createKnowledgeImageV5({ objects: [] });
  const store = DurableKnowledgeImageStoreV5.open(path, initial);
  let committed;
  try {
    assert.equal(
      inspectKnowledgeImageV5(readFileSync(path)).stateRoot,
      initial.stateRoot
    );
    const tx = store.beginTransaction();
    tx.addObject({
      kind: 'chunk',
      bytes: new TextEncoder().encode('Public timetable'),
      meta: {},
    });
    committed = tx.commit();
  } finally {
    store.close();
  }
  const reopened = DurableKnowledgeImageStoreV5.open(path);
  try {
    assert.equal(reopened.stateRoot, committed.stateRoot);
    assert.notEqual(reopened.stateRoot, initial.stateRoot);
  } finally {
    reopened.close();
  }
  assert.deepEqual(readdirSync(directory), [name]);
});

test('Node durable V5 store supports writer leases when only the public lock name fits', (t) => {
  const { directory } = temporaryStorePath();
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const name = `${'k'.repeat(240)}.v5`;
  const path = join(directory, name);
  const image = createKnowledgeImageV5({ objects: [] });
  const store = DurableKnowledgeImageStoreV5.open(path, image, {
    lease: { ttlMs: 60_000, publication: 'hardlink' },
  });
  try {
    assert.equal(store.stateRoot, image.stateRoot);
    const tx = store.beginTransaction();
    tx.addObject({ kind: 'chunk', bytes: new TextEncoder().encode('Public timetable'), meta: {} });
    assert.ok(tx.commit().commitDigest);
  } finally {
    store.close();
  }
  assert.deepEqual(readdirSync(directory), [name]);
});

test('recovering a long lease after a directory move leaves its sibling usable', (t) => {
  const { directory } = temporaryStorePath();
  const moved = `${directory}-moved`;
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const name = `${'a'.repeat(240)}.v5`;
  const other = `${'b'.repeat(240)}.v5`;
  // Exit without releasing the lease so Windows can move the directory.
  execFileSync(process.execPath, [
    '--input-type=module',
    '-e',
    `import { DurableKnowledgeWriterLeaseV5 } from ${JSON.stringify(new URL('../dist/node.js', import.meta.url).href)};
     DurableKnowledgeWriterLeaseV5.acquire(process.argv[1], {
       publication: 'hardlink', ttlMs: 10, now: () => 0,
     });`,
    join(directory, `${name}.lock`),
  ]);
  renameSync(directory, moved);
  t.after(() => rmSync(moved, { recursive: true, force: true }));
  const image = createKnowledgeImageV5({ objects: [] });
  const lease = { publication: 'hardlink', ttlMs: 10, now: () => 11 };
  const sibling = DurableKnowledgeImageStoreV5.open(join(moved, other), image, { lease });
  try {
    const recovered = DurableKnowledgeImageStoreV5.open(join(moved, name), image, {
      lease: { ...lease, recoverStale: true },
    });
    recovered.close();
    assert.equal(sibling.snapshot().stateRoot, image.stateRoot);
    assert.equal(readdirSync(moved).filter((n) => n.endsWith('.record')).length, 1);
  } finally {
    sibling.close();
  }
  assert.deepEqual(readdirSync(moved).sort(), [name, other]);
});

test('Node durable V5 store rejects corruption and removes its lock', () => {
  const { directory, path } = temporaryStorePath();
  try {
    const store = DurableKnowledgeImageStoreV5.open(path, createKnowledgeImageV5({
      objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('hello'), meta: {} }],
    }));
    store.close();

    const corrupted = new Uint8Array(readFileSync(path));
    corrupted[corrupted.length - 1] ^= 0x01;
    writeFileSync(path, corrupted);
    assert.throws(() => DurableKnowledgeImageStoreV5.open(path), /digest|root|CBOR|segment/i);
    assert.equal(readdirSync(directory).includes('knowledge.v5.lock'), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Node durable V5 store recovers from a torn newer superblock', () => {
  const { directory, path } = temporaryStorePath();
  try {
    const image = createKnowledgeImageV5({
      objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('hello'), meta: {} }],
    });
    const store = DurableKnowledgeImageStoreV5.open(path, image);
    store.close();

    const torn = new Uint8Array(readFileSync(path));
    const newer = torn.slice(16, 144);
    const newerView = new DataView(newer.buffer);
    newerView.setBigUint64(8, 2n, true);
    newerView.setBigUint64(16, 0n, true);
    newer.set(Buffer.from(digestDomain('superblock', newer.slice(0, 96)).slice(7), 'hex'), 96);
    torn.set(newer, 144);
    writeFileSync(path, torn);

    const recovered = DurableKnowledgeImageStoreV5.open(path);
    assert.equal(inspectKnowledgeImageV5(recovered.snapshot().bytes).activeSuperblock, 'A');
    assert.equal(recovered.stateRoot, image.stateRoot);
    recovered.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Node durable V5 store atomically adopts only a verified fast-forward', () => {
  const { directory, path } = temporaryStorePath();
  try {
    const base = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
    const remote = createKnowledgeImageV5({ baseImage: base, actor: 'remote', objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('next'), meta: {} }] });
    const branch = createKnowledgeImageV5({ baseImage: base, actor: 'branch', objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('other'), meta: {} }] });
    const store = DurableKnowledgeImageStoreV5.open(path, base);
    const adopted = store.fastForward(remote, 'sha256-' + 'a'.repeat(64), 'sha256-' + 'a'.repeat(64));
    assert.equal(adopted.commitDigest, remote.commitDigest);
    const persisted = new Uint8Array(readFileSync(path));
    assert.deepEqual([...persisted], [...remote.bytes]);
    assert.throws(() => store.fastForward(branch), /direct remote-ahead|diverged/i);
    assert.deepEqual([...readFileSync(path)], [...persisted]);
    store.close();
    const reopened = DurableKnowledgeImageStoreV5.open(path);
    assert.equal(reopened.stateRoot, remote.stateRoot);
    reopened.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Node durable V5 store atomically persists an authorized two-parent merge', () => {
  const { directory, path } = temporaryStorePath();
  try {
    const base = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
    const local = createKnowledgeImageV5({ baseImage: base, actor: 'local', objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('local'), meta: {} }] });
    const remote = createKnowledgeImageV5({ baseImage: base, actor: 'remote', objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('remote'), meta: {} }] });
    const keyringRoot = 'sha256-' + 'a'.repeat(64);
    const plan = planKnowledgeSyncMergeV5(local, remote, base, keyringRoot, keyringRoot, keyringRoot);
    const resolution = { decisions: plan.conflicts.map((conflict) => ({ kind: conflict.kind, key: conflict.key, choice: 'local' })) };
    const store = DurableKnowledgeImageStoreV5.open(path, local);
    const before = new Uint8Array(readFileSync(path));
    assert.throws(() => store.merge(remote, base, { plan, resolution, authorize: () => false }, keyringRoot, keyringRoot, keyringRoot), /authorization/i);
    assert.deepEqual([...readFileSync(path)], [...before]);
    const merged = store.merge(remote, base, { plan, resolution, authorize: () => true }, keyringRoot, keyringRoot, keyringRoot);
    assert.deepEqual(merged.commit.parents, [local.commitDigest, remote.commitDigest]);
    assert.deepEqual([...readFileSync(path)], [...merged.bytes]);
    store.close();
    const reopened = DurableKnowledgeImageStoreV5.open(path);
    assert.equal(reopened.stateRoot, merged.stateRoot);
    reopened.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
