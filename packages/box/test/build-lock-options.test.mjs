import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { withBuildLock } from '../dist/build-lock.js';

test('withBuildLock rejects >32-bit timer durations and ignores inherited options', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-lock-opts-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  for (const options of [
    { waitMs: 2_147_483_648 },
    { waitMs: Number.MAX_VALUE },
    { retryMs: 2_147_483_648 },
    { windowsEpermWaitMs: 2_147_483_648 },
    { windowsCleanupWaitMs: 2_147_483_648 },
  ]) {
    await assert.rejects(
      () => withBuildLock(dir, async () => 'unexpected', options),
      { name: 'RangeError' }
    );
  }

  // Inherited options on the prototype must not override defaults or trigger RangeError.
  const inherited = Object.create({
    waitMs: -1,
    retryMs: 0,
    platform: 'win32',
  });
  const ok = await withBuildLock(dir, async () => 'done', inherited);
  assert.equal(ok, 'done');

  // Null options must fall back to defaults instead of throwing TypeError.
  const okNull = await withBuildLock(dir, async () => 'null-ok', null);
  assert.equal(okNull, 'null-ok');
});
