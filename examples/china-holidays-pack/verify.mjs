// Mount verification/skills.v5, search it for the make-up workday rule,
// export a redacted receipt bundle, verify and cite it with the CLI, and
// confirm a tampered copy is rejected. Run build.mjs first.
// Usage: node examples/china-holidays-pack/verify.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');

assert.ok(
  existsSync(imagePath),
  'verification/skills.v5 is missing; run: node examples/china-holidays-pack/build.mjs'
);

const core = await import(
  pathToFileURL(path.join(repo, 'packages/core/dist/index.js')).href
);

function runCli(args) {
  return spawnSync(process.execPath, [cliBin, ...args], { cwd: repo, encoding: 'utf8' });
}

const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 must match its pin');

core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(image.stateRoot, pins.scopes.skills.stateRoot, 'stateRoot must match its pin');

const policy = JSON.parse(readFileSync(policyPath, 'utf8'));
const expression = 'FROM chunk SEARCH "make-up workday" LIMIT 5';
const queryResult = core.queryKnowledgeImageV5(image, expression);
const authorization = core.evaluateKnowledgeQueryPolicyV5(
  image,
  queryResult,
  policy,
  'box:reader',
  'query'
);
assert.ok(authorization.allowedHits.length > 0, 'expected a make-up workday hit');

const hit = authorization.allowedHits[0];
const receiptId = 'qr_20260214c41a000000000001';
const receiptBody = {
  version: 'openclaw-knolo-query-v1',
  receiptId,
  createdAt: new Date().toISOString(),
  imageId: 'skills',
  byteSha256,
  stateRoot: image.stateRoot,
  caller: { agentId: 'calendar-demo', runId: 'china-holidays-check' },
  query: expression,
  match: 'all',
  hitCount: authorization.allowedHits.length,
  durationMs: 2,
  queryResult,
  authorization,
  returned: [{ objectId: hit.objectId, start: 0, end: 120 }],
};
const rawReceipt = {
  ...receiptBody,
  recordDigest: core.digestDomain('openclaw-query-receipt', core.canonicalCbor(receiptBody)),
};

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-china-holidays-verify-'));
try {
  const auditDir = path.join(tmp, 'audit');
  mkdirSync(auditDir, { recursive: true });
  writeFileSync(path.join(auditDir, `${receiptId}.json`), `${JSON.stringify(rawReceipt, null, 2)}\n`);

  const bundleOut = path.join(tmp, 'search.receipt.json');
  const exported = runCli([
    'receipt', 'export', receiptId,
    '--audit-dir', auditDir,
    '--policy', policyPath,
    '--redact',
    '--out', bundleOut,
  ]);
  assert.equal(exported.status, 0, exported.stderr);

  const verified = runCli(['receipt', 'verify', bundleOut, '--pack', imagePath]);
  assert.equal(verified.status, 0, verified.stderr);
  const verifyReport = JSON.parse(verified.stdout);
  assert.equal(verifyReport.ok, true);
  assert.equal(verifyReport.integrity, 'record-and-replay');
  assert.equal(verifyReport.redactedCaller, true);

  const cited = runCli(['receipt', 'cite', bundleOut, '--pack', imagePath]);
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  assert.equal(citeReport.pack.byteSha256, byteSha256);
  assert.equal(citeReport.pack.stateRoot, image.stateRoot);

  // Tampering with a replayed query term must fail verification.
  const tamperedBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedBundle.receipt.queryResult.plan.terms = ['nonexistentterm'];
  const tamperedPath = path.join(tmp, 'tampered.receipt.json');
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tampered = runCli(['receipt', 'verify', tamperedPath, '--pack', imagePath]);
  assert.notEqual(tampered.status, 0, 'tampered bundle must fail verify');

  console.log(
    JSON.stringify(
      {
        ok: true,
        query: expression,
        hits: authorization.allowedHits.length,
        byteSha256,
        stateRoot: image.stateRoot,
        bundleSha256: citeReport.bundleSha256,
        verifyOk: verifyReport.ok,
        tamperedRejected: tampered.status !== 0,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
