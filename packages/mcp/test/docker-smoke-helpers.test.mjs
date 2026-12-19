import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  capture,
  parseInspectOutput,
  writePinConfig,
} from '../scripts/docker-smoke.mjs';

test('writePinConfig writes mutated config with world-readable 0644 permissions under restrictive umask', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-docker-smoke-'));
  const previousUmask = process.umask(0o077);
  try {
    const fixture = {
      root,
      config: {
        agentId: 'mcp',
        mounts: [{ id: 'demo', sha256: '11'.repeat(32) }],
      },
    };
    const configPath = await writePinConfig(fixture, 'bad-hash', (config) => {
      config.mounts[0].sha256 = 'ab'.repeat(32);
    });
    assert.equal(configPath, path.join(root, 'bad-hash.json'));
    const written = JSON.parse(await readFile(configPath, 'utf8'));
    assert.equal(written.mounts[0].sha256, 'ab'.repeat(32));
    assert.equal(fixture.config.mounts[0].sha256, '11'.repeat(32));
    if (process.platform !== 'win32') {
      const info = await stat(configPath);
      assert.equal(info.mode & 0o777, 0o644);
    }
  } finally {
    process.umask(previousUmask);
    await rm(root, { recursive: true, force: true });
  }
});

test('capture rejects cleanly on missing executable instead of emitting an unhandled error', async () => {
  await assert.rejects(
    () => capture('nonexistent-knolo-docker-binary-99999', ['--version']),
    (error) => error && error.code === 'ENOENT'
  );
});

test('parseInspectOutput rejects non-zero exit codes and empty inspect output', () => {
  assert.throws(
    () =>
      parseInspectOutput(
        { code: 1, stdout: '', stderr: 'Error: No such image' },
        'knolo-mcp:smoke'
      ),
    /No such image/
  );
  assert.throws(
    () =>
      parseInspectOutput(
        { code: 0, stdout: '[]', stderr: '' },
        'knolo-mcp:smoke'
      ),
    /Unexpected docker image inspect output/
  );
  const cfg = parseInspectOutput(
    {
      code: 0,
      stdout: JSON.stringify([
        { Config: { User: 'knolo', ExposedPorts: null } },
      ]),
      stderr: '',
    },
    'knolo-mcp:smoke'
  );
  assert.equal(cfg.User, 'knolo');
});
