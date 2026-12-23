import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { withBuildLock } from '../dist/build-lock.js';

test('withBuildLock refuses non-directory .build.lock replacement during cleanup and acquires/releases cleanly', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-box-lock-'));
  try {
    const ok = await withBuildLock(dir, async () => 'done', {
      waitMs: 500,
      retryMs: 10,
    });
    assert.equal(ok, 'done');

    // If .build.lock is swapped to a regular file mid-action, removeBuildLock must refuse cleanly with BOX_CONFIG
    await assert.rejects(
      () =>
        withBuildLock(
          dir,
          async () => {
            const lockPath = path.join(dir, '.build.lock');
            rmdirSync(lockPath);
            writeFileSync(lockPath, 'tampered', 'utf8');
            return 'ok';
          },
          { waitMs: 500, retryMs: 10 }
        ),
      /not a directory/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('withBuildLock survives action throwing an error whose code getter throws', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-box-lock-err-'));
  try {
    const hostileError = {
      get code() {
        throw new Error('hostile getter');
      },
    };
    await assert.rejects(
      () =>
        withBuildLock(
          dir,
          async () => {
            throw hostileError;
          },
          { waitMs: 500, retryMs: 10 }
        ),
      (err) => err === hostileError
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
