// Offline smoke test for the Windows Rust/Python/PowerShell 5.1 CI pack.
// Usage: node --test examples/windows-rust-python-ci-pack/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const verDir = path.join(here, 'verification');
const packPath = path.join(verDir, 'skills.v5');
const policyPath = path.join(verDir, 'policy.json');
const receiptPath = path.join(verDir, 'search.receipt.json');
const pins = JSON.parse(readFileSync(path.join(verDir, 'pins.json'), 'utf8')).scopes.skills;
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');

test('pack bytes match pins.json and pass knolo verify', () => {
  const bytes = readFileSync(packPath);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  assert.equal(sha256, pins.sha256);

  const verify = spawnSync(process.execPath, [cliBin, 'verify', packPath], {
    cwd: repo,
    encoding: 'utf8',
  });
  assert.equal(verify.status, 0, verify.stderr || verify.stdout);
  const parsed = JSON.parse(verify.stdout);
  assert.equal(parsed.verified, true);
  assert.equal(parsed.stateRoot, pins.stateRoot);
});

test('committed redacted receipt verifies, cites, and rejects tampering', () => {
  const verify = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'verify', receiptPath, '--pack', packPath],
    { cwd: repo, encoding: 'utf8' }
  );
  assert.equal(verify.status, 0, verify.stderr || verify.stdout);
  const verified = JSON.parse(verify.stdout);
  assert.equal(verified.ok, true);
  assert.equal(verified.version, 'knolo-receipt-bundle-v1');
  assert.equal(verified.byteSha256, pins.sha256);
  assert.equal(verified.stateRoot, pins.stateRoot);
  assert.equal(verified.redactedCaller, true);
  assert.equal(verified.decision, 'allow');

  const cite = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'cite', receiptPath, '--pack', packPath],
    { cwd: repo, encoding: 'utf8' }
  );
  assert.equal(cite.status, 0, cite.stderr || cite.stdout);
  const cited = JSON.parse(cite.stdout);
  assert.equal(cited.version, 'knolo-verified-answer-v1');
  assert.equal(cited.pack.byteSha256, pins.sha256);
  assert.equal(cited.pack.stateRoot, pins.stateRoot);

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-win-rust-py-tamper-'));
  try {
    const tampered = JSON.parse(readFileSync(receiptPath, 'utf8'));
    tampered.pack.byteSha256 = '0'.repeat(64);
    const tamperedPath = path.join(tmp, 'tampered.receipt.json');
    writeFileSync(tamperedPath, JSON.stringify(tampered, null, 2) + '\n', 'utf8');

    const bad = spawnSync(
      process.execPath,
      [cliBin, 'receipt', 'verify', tamperedPath, '--pack', packPath],
      { cwd: repo, encoding: 'utf8' }
    );
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr || bad.stdout, /digest mismatch/i);
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('mounted image answers stdio MCP query with a qr_ receipt id', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-win-rust-py-mcp-'));
  try {
    const auditDir = path.join(tmp, 'audit');
    mkdirSync(auditDir, { recursive: true });
    const configPath = path.join(tmp, 'knolo-mcp-shared.json');
    writeFileSync(
      configPath,
      JSON.stringify(
        {
          agentId: 'pack-reader',
          auditDir,
          mounts: [
            {
              id: 'skills',
              path: packPath,
              sha256: pins.sha256,
              stateRoot: pins.stateRoot,
              policyPath,
              agents: ['pack-reader'],
              principal: 'box:reader',
            },
          ],
        },
        null,
        2
      ) + '\n',
      'utf8'
    );

    const res = spawnSync(process.execPath, [path.join(here, 'query.mjs'), 'core.symlinks'], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, KNOLO_MCP_CONFIG: configPath },
    });
    assert.equal(res.status, 0, res.stderr || res.stdout);
    const parsed = JSON.parse(res.stdout);
    assert.equal(Array.isArray(parsed.paths) && parsed.paths.length > 0, true);
    assert.match(parsed.receiptId, /^qr_/);
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
});
