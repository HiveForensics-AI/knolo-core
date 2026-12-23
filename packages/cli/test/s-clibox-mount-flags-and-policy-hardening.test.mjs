import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runMountCli } from '../bin/mount.mjs';

test('runMountCli rejects non-array, sparse, NUL-byte, duplicate, blank, and short-flag argv', async () => {
  await assert.rejects(() => runMountCli(null), /array of strings/);

  const sparse = ['list', '--config', 'a.json'];
  delete sparse[1];
  await assert.rejects(() => runMountCli(sparse), /must be strings/);

  await assert.rejects(
    () => runMountCli(['list', '--config', 'a\0b.json']),
    /NUL bytes/
  );
  await assert.rejects(
    () => runMountCli(['list', '--config', '   ']),
    /--config requires a value/
  );
  await assert.rejects(
    () => runMountCli(['list', '--config', 'a.json', '--config', 'b.json']),
    /Duplicate option --config/
  );
  await assert.rejects(
    () => runMountCli(['list', '-x', '--config', 'a.json']),
    /Unknown option -x/
  );

  // Revoked Proxy args fails closed as a non-array instead of leaking TypeError.
  const { proxy: revokedArgs, revoke } = Proxy.revocable(['list'], {});
  revoke();
  await assert.rejects(
    () => runMountCli(revokedArgs),
    (error) =>
      error instanceof Error &&
      !(error instanceof TypeError) &&
      /array of strings/.test(error.message)
  );
});

test('runMountCli rejects config JSON containing own __proto__ keys', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-mount-proto-'));
  try {
    const cfg = path.join(dir, 'knolo-mcp.json');
    writeFileSync(cfg, '{"__proto__":{"polluted":true},"mounts":[]}', 'utf8');
    await assert.rejects(
      () => runMountCli(['list', '--config', cfg], { cwd: dir }),
      /invalid JSON/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
