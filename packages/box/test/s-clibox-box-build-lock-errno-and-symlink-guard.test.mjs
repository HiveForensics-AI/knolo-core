import assert from 'node:assert/strict';
import {
  mkdtempSync,
  rmSync,
  rmdirSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { withBuildLock } from '../dist/build-lock.js';
import { BoxError } from '../dist/errors.js';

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
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /not a directory/.test(err.message)
    );

    // If .build.lock is swapped to a symlink/junction mid-action, removeBuildLock must refuse cleanly
    const targetDir = mkdtempSync(path.join(tmpdir(), 'knolo-box-lock-tgt-'));
    try {
      const symDir = mkdtempSync(path.join(tmpdir(), 'knolo-box-lock-sym-'));
      try {
        await assert.rejects(
          () =>
            withBuildLock(
              symDir,
              async () => {
                const lockPath = path.join(symDir, '.build.lock');
                rmdirSync(lockPath);
                symlinkSync(
                  targetDir,
                  lockPath,
                  process.platform === 'win32' ? 'junction' : 'dir'
                );
                return 'ok';
              },
              { waitMs: 500, retryMs: 10 }
            ),
          (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
        );
      } finally {
        rmSync(symDir, { recursive: true, force: true });
      }
    } finally {
      rmSync(targetDir, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('withBuildLock survives action throwing an error whose code getter throws and guards -0/revoked options', async () => {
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

    await assert.rejects(
      () => withBuildLock(dir, async () => 'ok', { waitMs: -0 }),
      RangeError
    );

    const { proxy: revokedOpts, revoke } = Proxy.revocable({}, {});
    revoke();
    await assert.rejects(
      () => withBuildLock(dir, async () => 'ok', revokedOpts),
      (err) => err instanceof BoxError && err.code === 'BOX_CONFIG'
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
