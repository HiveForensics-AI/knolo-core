import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { DurableKnowledgeSyncReplayStoreV5 } from '../dist/node.js';

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

test('DurableKnowledgeSyncReplayStoreV5 refuses live and dangling symlinks and releases lock cleanly', (t) => {
  const dir = makeTempDir('knolo-sync-nofollow-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const realPath = join(dir, 'real-replay.v5');
  const seed = DurableKnowledgeSyncReplayStoreV5.open(realPath);
  seed.close();
  const savedBytes = readFileSync(realPath);

  const linkPath = join(dir, 'link-replay.v5');
  symlinkSync(realPath, linkPath);
  assert.throws(
    () => DurableKnowledgeSyncReplayStoreV5.open(linkPath),
    /regular file/i
  );
  assert.equal(existsSync(`${linkPath}.lock`), false);
  assert.deepEqual(readFileSync(realPath), savedBytes);

  const danglingPath = join(dir, 'dangling-replay.v5');
  symlinkSync(join(dir, 'does-not-exist.v5'), danglingPath);
  assert.throws(
    () => DurableKnowledgeSyncReplayStoreV5.open(danglingPath),
    /regular file/i
  );
  assert.equal(existsSync(`${danglingPath}.lock`), false);
  assert.equal(existsSync(join(dir, 'does-not-exist.v5')), false);
});

test('DurableKnowledgeSyncReplayStoreV5 rejects trailing directory paths, oversized files, and preserves pre-existing lock paths on error', (t) => {
  const dir = makeTempDir('knolo-sync-paths-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  for (const badPath of [
    dir,
    `${dir}/`,
    `${dir}\\`,
    '.',
    '..',
    `${dir}/.`,
    `${dir}/..`,
    `${dir}/sub/.`,
    `${dir}/sub/..`,
  ]) {
    assert.throws(
      () => DurableKnowledgeSyncReplayStoreV5.open(badPath),
      /directory path|filePath|path/i,
      `expected rejection for ${JSON.stringify(badPath)}`
    );
  }
  assert.equal(existsSync(`${dir}.lock`), false);

  // Existing directory at lockPath must never be deleted when lock creation fails.
  const storePath = join(dir, 'guarded.v5');
  const lockDir = `${storePath}.lock`;
  mkdirSync(lockDir);
  writeFileSync(join(lockDir, 'sentinel.txt'), 'keep');
  assert.throws(
    () => DurableKnowledgeSyncReplayStoreV5.open(storePath),
    /already locked|EEXIST|EISDIR|EPERM/i
  );
  assert.equal(existsSync(lockDir), true);
  assert.equal(readFileSync(join(lockDir, 'sentinel.txt'), 'utf8'), 'keep');

  // Oversized store file is rejected before allocating unbounded memory.
  const bigPath = join(dir, 'oversized-replay.v5');
  writeFileSync(bigPath, '');
  truncateSync(bigPath, 16 * 1024 * 1024 + 1);
  assert.throws(
    () => DurableKnowledgeSyncReplayStoreV5.open(bigPath),
    /exceeds/i
  );
  assert.equal(existsSync(`${bigPath}.lock`), false);
});

test('DurableKnowledgeSyncReplayStoreV5 rejects prototype-stripped URL, URLSearchParams, DOMException, WeakRef, Promise, and revoked Proxy options', async (t) => {
  const dir = makeTempDir('knolo-sync-brands-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const storePath = join(dir, 'brands.v5');
    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(() => {});
    const xrRejected = vm.runInNewContext(
      'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
    );
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const throwingOpts = {};
    Object.defineProperty(throwingOpts, 'maxEntries', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });

    const badOptions = [
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.com'), null),
        { maxEntries: 16 }
      ),
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
        { maxEntries: 16 }
      ),
      Object.assign(Object.setPrototypeOf(new URLSearchParams('a=1'), null), {
        maxEntries: 16,
      }),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
        { maxEntries: 16 }
      ),
      Object.assign(Object.setPrototypeOf(new DOMException('d'), null), {
        maxEntries: 16,
      }),
      Object.assign(
        Object.setPrototypeOf(new DOMException('d'), Object.prototype),
        { maxEntries: 16 }
      ),
      Object.defineProperty(
        Object.assign(Object.setPrototypeOf(new DOMException('d'), null), {
          maxEntries: 16,
        }),
        Symbol.toStringTag,
        { value: 'Object', configurable: true }
      ),
      Object.assign(Object.setPrototypeOf(new WeakRef({}), null), {
        maxEntries: 16,
      }),
      Object.assign(
        Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
        { maxEntries: 16 }
      ),
      Object.assign(Object.setPrototypeOf(rejected, null), { maxEntries: 16 }),
      Object.assign(xrRejected, { maxEntries: 16 }),
      revoked.proxy,
      throwingOpts,
    ];

    for (const bad of badOptions) {
      assert.throws(
        () => DurableKnowledgeSyncReplayStoreV5.open(storePath, bad),
        /plain object/i
      );
    }
    assert.deepEqual(readdirSync(dir), []);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
