import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, symlink, unlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { withBuildLock } from '../dist/build-lock.js';
import { BoxError } from '../dist/errors.js';

test('withBuildLock canonicalizes relative output so process.chdir cannot orphan or steal another lock', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-lock-chdir-'));
  const prevCwd = process.cwd();
  t.after(async () => {
    process.chdir(prevCwd);
    await rm(root, { recursive: true, force: true });
  });

  const dirA = path.join(root, 'a');
  const dirB = path.join(root, 'b');
  await mkdir(dirA, { recursive: true });
  await mkdir(path.join(dirB, 'out', '.build.lock'), { recursive: true });

  process.chdir(dirA);
  const res = await withBuildLock('out', async () => {
    process.chdir(dirB);
    return 'done';
  });
  assert.equal(res, 'done');
  assert.equal(existsSync(path.join(dirA, 'out', '.build.lock')), false);
  assert.equal(existsSync(path.join(dirB, 'out', '.build.lock')), true);
});

test(
  'withBuildLock canonicalizes symlink output so retargeting the symlink cannot orphan or steal another lock',
  { skip: process.platform === 'win32' },
  async (t) => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-lock-link-'));
    t.after(() => rm(root, { recursive: true, force: true }));

    const dirA = path.join(root, 'a');
    const dirB = path.join(root, 'b');
    const alias = path.join(root, 'alias');
    await mkdir(dirA, { recursive: true });
    await mkdir(path.join(dirB, '.build.lock'), { recursive: true });
    await symlink(dirA, alias);

    const res = await withBuildLock(alias, async () => {
      await unlink(alias);
      await symlink(dirB, alias);
      return 'ok';
    });
    assert.equal(res, 'ok');
    assert.equal(existsSync(path.join(dirA, '.build.lock')), false);
    assert.equal(existsSync(path.join(dirB, '.build.lock')), true);
  }
);

test('withBuildLock validates output, action, platform, and -0 durations before touching disk', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-lock-val-'));
  const prevCwd = process.cwd();
  t.after(async () => {
    process.chdir(prevCwd);
    await rm(root, { recursive: true, force: true });
  });

  process.chdir(root);
  for (const badOutput of ['', '   ', path.join(root, 'a\0b'), null, 123]) {
    await assert.rejects(
      () => withBuildLock(badOutput, async () => 'nope'),
      (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
    );
  }
  assert.equal(existsSync(path.join(root, '   ')), false);

  const missingDir = path.join(root, 'never-created');
  await assert.rejects(
    () => withBuildLock(missingDir, 'not-a-function'),
    TypeError
  );
  assert.equal(existsSync(missingDir), false);

  const validDir = path.join(root, 'valid');
  for (const badPlatform of ['', '   ', 123, null]) {
    await assert.rejects(
      () =>
        withBuildLock(validDir, async () => 'nope', { platform: badPlatform }),
      TypeError
    );
  }

  await assert.rejects(
    () => withBuildLock(validDir, async () => 'nope', { waitMs: -0 }),
    RangeError
  );

  // Null options and inherited prototype options keep existing compatibility.
  assert.equal(
    await withBuildLock(validDir, async () => 'null-ok', null),
    'null-ok'
  );
  assert.equal(
    await withBuildLock(
      validDir,
      async () => 'proto-ok',
      Object.create({ platform: 123, waitMs: -1 })
    ),
    'proto-ok'
  );
});
