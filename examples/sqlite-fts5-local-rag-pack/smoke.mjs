// Smoke test for the SQLite FTS5 Local RAG Pack (Apache-2.0, offline).
// Usage: node --test examples/sqlite-fts5-local-rag-pack/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const verifyDir = path.join(here, 'verification');
const packPath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const receiptPath = path.join(verifyDir, 'search.receipt.json');
const citeCommittedPath = path.join(verifyDir, 'search.cite.json');

function runNode(script, args, env = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
}

test('sqlite-fts5-local-rag-pack verifies pin, queries via MCP, and replays redacted receipts fail-closed', () => {
  const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
  const packBytes = readFileSync(packPath);
  const sha = createHash('sha256').update(packBytes).digest('hex');
  assert.equal(sha, pins.scopes.skills.sha256);

  const verifyPack = runNode(cliBin, ['verify', packPath]);
  assert.equal(verifyPack.status, 0, verifyPack.stderr || verifyPack.stdout);

  const verifyCommitted = runNode(cliBin, [
    'receipt',
    'verify',
    receiptPath,
    '--pack',
    packPath,
  ]);
  assert.equal(verifyCommitted.status, 0, verifyCommitted.stderr || verifyCommitted.stdout);
  const committedReport = JSON.parse(verifyCommitted.stdout);
  assert.equal(committedReport.ok, true);
  assert.equal(committedReport.redactedCaller, true);
  assert.equal(committedReport.byteSha256, sha);
  assert.equal(committedReport.stateRoot, pins.scopes.skills.stateRoot);

  const committedCite = JSON.parse(readFileSync(citeCommittedPath, 'utf8'));
  assert.equal(committedCite.version, 'knolo-verified-answer-v1');
  assert.equal(committedCite.pack.byteSha256, sha);
  assert.equal(committedCite.pack.stateRoot, pins.scopes.skills.stateRoot);

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-fts5-smoke-'));
  try {
    const tampered = JSON.parse(readFileSync(receiptPath, 'utf8'));
    tampered.receipt.query = 'tampered-query-must-fail';
    const tamperedPath = path.join(tmp, 'tampered.receipt.json');
    writeFileSync(tamperedPath, JSON.stringify(tampered, null, 2));
    const verifyTampered = runNode(cliBin, [
      'receipt',
      'verify',
      tamperedPath,
      '--pack',
      packPath,
    ]);
    assert.notEqual(verifyTampered.status, 0);

    const auditDir = path.join(tmp, 'audit');
    mkdirSync(auditDir, { recursive: true });
    const mcpConfig = path.join(tmp, 'knolo-mcp.json');
    writeFileSync(
      mcpConfig,
      JSON.stringify(
        {
          agentId: 'pack-reader',
          auditDir,
          mounts: [
            {
              id: 'skills',
              path: packPath,
              sha256: sha,
              stateRoot: pins.scopes.skills.stateRoot,
              policyPath,
              agents: ['pack-reader'],
              principal: 'box:reader',
            },
          ],
        },
        null,
        2
      )
    );
    const q = runNode(path.join(here, 'query.mjs'), ['remove_diacritics wal_checkpoint bm25'], {
      KNOLO_MCP_CONFIG: mcpConfig,
    });
    assert.equal(q.status, 0, q.stderr || q.stdout);
    const qOut = JSON.parse(q.stdout);
    assert.ok(Array.isArray(qOut.paths) && qOut.paths.length >= 1);
    assert.ok(qOut.receiptId.startsWith('qr_'));

    const exported = path.join(tmp, 'live.receipt.json');
    const expRes = runNode(cliBin, [
      'receipt',
      'export',
      qOut.receiptId,
      '--config',
      mcpConfig,
      '--redact',
      '--out',
      exported,
    ]);
    assert.equal(expRes.status, 0, expRes.stderr || expRes.stdout);

    const citeOut = path.join(tmp, 'live.cite.json');
    const citeRes = runNode(cliBin, [
      'receipt',
      'cite',
      exported,
      '--pack',
      packPath,
      '--out',
      citeOut,
    ]);
    assert.equal(citeRes.status, 0, citeRes.stderr || citeRes.stdout);
    const cite = JSON.parse(readFileSync(citeOut, 'utf8'));
    assert.equal(cite.version, 'knolo-verified-answer-v1');
    assert.equal(cite.pack.byteSha256, sha);
    assert.equal(cite.pack.stateRoot, pins.scopes.skills.stateRoot);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
