import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const pinsPath = path.join(verifyDir, 'pins.json');
const receiptPath = path.join(verifyDir, 'search.receipt.json');

const coreUrl = pathToFileURL(
  path.join(repo, 'packages/core/dist/index.js')
).href;
const core = await import(coreUrl);

test('committed skills.v5 matches pins.json sha256 and stateRoot', () => {
  const bytes = readFileSync(imagePath);
  const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
  const sha256 = createHash('sha256').update(bytes).digest('hex');

  assert.equal(sha256, pins.scopes.skills.sha256);
  core.verifyKnowledgeImageV5(bytes);
  const image = core.mountKnowledgeImageV5(bytes);
  assert.equal(image.stateRoot, pins.scopes.skills.stateRoot);
});

test('all five PostgreSQL RLS skills return deterministic hits', () => {
  const bytes = readFileSync(imagePath);
  const image = core.mountKnowledgeImageV5(bytes);
  const policy = JSON.parse(readFileSync(path.join(verifyDir, 'policy.json'), 'utf8'));

  const queries = [
    'FROM chunk SEARCH "FORCE ROW LEVEL SECURITY" LIMIT 3',
    'FROM chunk SEARCH "PgBouncer" LIMIT 3',
    'FROM chunk SEARCH "security_invoker" LIMIT 3',
    'FROM chunk SEARCH "InitPlan" LIMIT 3',
    'FROM chunk SEARCH "relforcerowsecurity" LIMIT 3',
  ];

  for (const expr of queries) {
    const qr = core.queryKnowledgeImageV5(image, expr);
    const auth = core.evaluateKnowledgeQueryPolicyV5(
      image,
      qr,
      policy,
      'box:reader',
      'query'
    );
    assert.ok(auth.allowedHits.length > 0, `expected hits for: ${expr}`);
  }
});

test('committed receipt bundle verifies and cites cleanly against skills.v5', () => {
  const verify = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'verify', receiptPath, '--pack', imagePath],
    { cwd: repo, encoding: 'utf8' }
  );
  assert.equal(verify.status, 0, verify.stderr);
  const verifyJson = JSON.parse(verify.stdout);
  assert.equal(verifyJson.ok, true);
  assert.equal(verifyJson.integrity, 'record-and-replay');
  assert.equal(verifyJson.redactedCaller, true);

  const cite = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'cite', receiptPath, '--pack', imagePath],
    { cwd: repo, encoding: 'utf8' }
  );
  assert.equal(cite.status, 0, cite.stderr);
  const citeJson = JSON.parse(cite.stdout);
  assert.equal(citeJson.version, 'knolo-verified-answer-v1');
  assert.equal(citeJson.pack.byteSha256, verifyJson.byteSha256);
  assert.equal(citeJson.pack.stateRoot, verifyJson.stateRoot);
});

test('end-to-end live @knolo/mcp verification and tamper rejection pass', () => {
  const run = spawnSync(
    process.execPath,
    [path.join(here, 'verify.mjs')],
    { cwd: repo, encoding: 'utf8' }
  );
  assert.equal(run.status, 0, run.stderr);
  const summary = JSON.parse(run.stdout);
  assert.equal(summary.ok, true);
  assert.equal(summary.verifyOk, true);
  assert.equal(summary.tamperedRejected, true);
  assert.ok(summary.receiptId.startsWith('qr_'));
});
