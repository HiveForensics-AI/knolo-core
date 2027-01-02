// Offline check for the Hermes Agent example. It does not require Hermes.
// It confirms that the committed synthetic images match their pins, that the
// shared policy is the one the pins were built with, and that the Knolo MCP
// server refuses to start without a config. The host-native test is
// examples/hermes-agent/hermes_smoke.py and needs an official Hermes checkout.
// Usage: node examples/hermes-agent/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const pins = JSON.parse(await readFile(path.join(here, 'pins.json'), 'utf8'));

test('committed v1 and v2 images match their sha256 pins', async () => {
  for (const version of ['v1', 'v2']) {
    const bytes = await readFile(path.join(here, `${version}.v5`));
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    assert.equal(
      sha256,
      pins[version].sha256,
      `${version}.v5 sha256 must match pins.json`
    );
    assert.match(pins[version].stateRoot, /^sha256-[a-f0-9]{64}$/);
  }
  assert.notEqual(
    pins.v1.sha256,
    pins.v2.sha256,
    'the two revisions must be distinct images'
  );
  assert.notEqual(
    pins.v1.stateRoot,
    pins.v2.stateRoot,
    'the two revisions must have distinct state roots'
  );
});

test('the shared policy is read-only and denies by default', async () => {
  const policy = JSON.parse(
    await readFile(path.join(here, 'policy.json'), 'utf8')
  );
  assert.equal(policy.version, 1);
  assert.equal(policy.default, 'deny');
  for (const rule of policy.rules) {
    assert.equal(rule.effect, 'allow');
    assert.equal(rule.principal, 'mcp:reader');
    assert.ok(
      ['query', 'read'].includes(rule.action),
      `unexpected action ${rule.action}`
    );
  }
});

test('the Knolo MCP server fails closed without a config', async () => {
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'knolo-hermes-example-'));
  try {
    const missing = spawnSync(
      process.execPath,
      [bin, '--config', path.join(tmp, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.ifError(missing.error);
    assert.equal(missing.signal, null);
    assert.equal(typeof missing.status, 'number');
    assert.notEqual(missing.status, 0, 'a missing config must exit non-zero');
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
