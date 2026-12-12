import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  LOCKFILE_NAME,
  cachePath,
  readLockfile,
  validateLockfileUpdate,
} from '../bin/registry/lockfile.mjs';
import { runHubOutdated } from '../bin/registry/outdated.mjs';

test('readLockfile rejects null packs field fail-closed', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-lockfile-'));
  const file = path.join(dir, LOCKFILE_NAME);
  try {
    await writeFile(
      file,
      `${JSON.stringify({ registry: 'https://hub.example', packs: null })}\n`
    );
    await assert.rejects(
      readLockfile(file, { required: true }),
      /knolo\.lock\.json\.packs must be an object/
    );
    await assert.rejects(
      validateLockfileUpdate({
        cwd: dir,
        registry: 'https://hub.example',
        manifest: {
          name: 'acme/demo',
          version: '1.0.0',
          sha256: 'a'.repeat(64),
        },
      }),
      /knolo\.lock\.json\.packs must be an object/
    );
    await assert.rejects(
      runHubOutdated([], { cwd: dir }),
      /knolo\.lock\.json\.packs must be an object/
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('validateLockfileUpdate ignores inherited Object.prototype keys in packs', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-lockfile-proto-'));
  const file = path.join(dir, LOCKFILE_NAME);
  const protoKey = 'acme/proto-inherited-test';
  Object.defineProperty(Object.prototype, protoKey, {
    value: { sha256: 'a'.repeat(64) },
    configurable: true,
    writable: true,
  });
  try {
    await writeFile(
      file,
      `${JSON.stringify({ registry: 'https://hub.example', packs: {} })}\n`
    );
    const result = await validateLockfileUpdate({
      cwd: dir,
      registry: 'https://hub.example',
      manifest: {
        name: protoKey,
        version: '1.0.0',
        sha256: 'b'.repeat(64),
      },
    });
    assert.equal(result.entry.version, '1.0.0');
    assert.equal(result.entry.sha256, 'b'.repeat(64));
  } finally {
    delete Object.prototype[protoKey];
    await rm(dir, { recursive: true, force: true });
  }
});

test('cachePath rejects path traversal and non-64-hex sha256 digests', () => {
  const home = path.join(os.tmpdir(), 'knolo-cache-test');
  for (const bad of [
    '../../escape',
    '../outside',
    'A'.repeat(64),
    'short',
    '',
    null,
    undefined,
  ]) {
    assert.throws(
      () => cachePath(home, bad),
      /64 lowercase hex/i,
      `expected cachePath to reject ${JSON.stringify(bad)}`
    );
  }
});
