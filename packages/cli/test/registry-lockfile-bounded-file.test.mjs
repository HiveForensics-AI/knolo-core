import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readLockfile } from '../bin/registry/lockfile.mjs';

test('readLockfile rejects non-regular files and lockfiles exceeding the 4 MiB limit', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-lockfile-bounded-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const subdir = path.join(dir, 'knolo.lock.json');
  await mkdir(subdir);
  await assert.rejects(() => readLockfile(subdir), /must be a regular file/);

  const bigLock = path.join(dir, 'big.lock.json');
  await writeFile(bigLock, Buffer.alloc(4 * 1024 * 1024 + 16, 0x20));
  await assert.rejects(() => readLockfile(bigLock), /exceeds size limit/);
});
