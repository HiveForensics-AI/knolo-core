import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const prepareFixture = path.join(
  repoRoot,
  'examples/google_adk_python/prepare-fixture.mjs'
);
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const sessionScript = path.join(here, 'session.mjs');
const smokeScript = path.join(here, 'smoke.mjs');

test('Letta session example has valid JavaScript syntax', () => {
  const result = spawnSync(process.execPath, ['--check', sessionScript], {
    encoding: 'utf8',
    timeout: 30_000,
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('Letta offline MCP smoke test passes end to end', async () => {
  const fixtureDir = await mkdtemp(path.join(tmpdir(), 'knolo-letta-fixture-'));
  try {
    const prep = spawnSync(process.execPath, [prepareFixture, fixtureDir], {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: 60_000,
    });
    assert.equal(prep.status, 0, prep.stderr || prep.stdout);
    const configPath = prep.stdout.trim();
    assert.ok(path.isAbsolute(configPath), `expected absolute config: ${configPath}`);

    const smoke = spawnSync(process.execPath, [smokeScript], {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: 60_000,
      env: {
        ...process.env,
        KNOLO_MCP_CONFIG: configPath,
        KNOLO_MCP_COMMAND: process.execPath,
        KNOLO_MCP_ARGS: JSON.stringify([mcpBin]),
      },
    });
    assert.equal(smoke.status, 0, smoke.stderr || smoke.stdout);

    const summary = JSON.parse(smoke.stdout.trim());
    assert.equal(summary.modelCalled, false);
    assert.equal(summary.verified, true);
    assert.equal(summary.quoteVerified, true);
    assert.equal(summary.failClosedChecked, true);
    assert.equal(summary.auditUnavailableChecked, true);
    assert.equal(summary.receiptVersion, 'openclaw-knolo-query-v1');
    assert.ok(
      typeof summary.receiptId === 'string' &&
        summary.receiptId.startsWith('qr_')
    );
  } finally {
    await rm(fixtureDir, { recursive: true, force: true });
  }
});
