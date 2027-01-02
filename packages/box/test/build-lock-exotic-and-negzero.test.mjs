import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { withBuildLock } from '../dist/build-lock.js';

test('withBuildLock rejects -0 durations and ignores exotic built-in option wrappers', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-box-lock-'));
  try {
    await assert.rejects(
      () => withBuildLock(dir, async () => 'ok', { waitMs: -0 }),
      RangeError
    );
    await assert.rejects(
      () => withBuildLock(dir, async () => 'ok', { windowsEpermWaitMs: -0 }),
      RangeError
    );

    const exoticOpts = new Date();
    Object.setPrototypeOf(exoticOpts, Object.prototype);
    exoticOpts.waitMs = -999;
    const result = await withBuildLock(dir, async () => 'done', exoticOpts);
    assert.equal(result, 'done');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
