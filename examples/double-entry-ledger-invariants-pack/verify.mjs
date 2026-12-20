// Run the zero-dependency double-entry ledger oracle, mount verification/skills.v5 locally,
// confirm all 5 skills are searchable under box:reader policy, export a redacted portable
// receipt bundle, verify it with `knolo receipt verify` and `knolo receipt cite`, and prove
// both receipt tampering and pack byte tampering fail closed.
// Usage: node examples/double-entry-ledger-invariants-pack/verify.mjs [--write]
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runLedgerOracle } from './verify-ledger-oracle.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const writeArtifacts = process.argv.includes('--write');

const coreUrl = pathToFileURL(
  path.join(repo, 'packages/core/dist/index.js')
).href;
const core = await import(coreUrl);

function runCli(args, cwd) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

// 1. Run executable mathematical and double-entry ledger oracle (1,000 seeded splits + trial balance).
const oracle = runLedgerOracle();
assert.equal(oracle.ok, true, 'ledger oracle failed');
assert.equal(oracle.seededSplitsVerified, 1000);

// 2. Verify pinned V5 image digest and stateRoot.
const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const policy = JSON.parse(readFileSync(policyPath, 'utf8'));

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(image.stateRoot, pins.scopes.skills.stateRoot, 'stateRoot pin');

// 3. Confirm all 5 skills are retrievable under box:reader policy.
for (const term of [
  'trial-balance',
  'reversal',
  'idempotencyKey',
  'Hamilton',
  'fx_clearing',
]) {
  const probe = core.queryKnowledgeImageV5(
    image,
    `FROM chunk SEARCH "${term}" LIMIT 5`
  );
  const auth = core.evaluateKnowledgeQueryPolicyV5(
    image,
    probe,
    policy,
    'box:reader',
    'query'
  );
  assert.ok(
    auth.allowedHits.length > 0,
    `expected at least one policy-allowed hit for "${term}"`
  );
}

const expression = 'FROM chunk SEARCH "Hamilton" LIMIT 5';
const queryResult = core.queryKnowledgeImageV5(image, expression);
const authorization = core.evaluateKnowledgeQueryPolicyV5(
  image,
  queryResult,
  policy,
  'box:reader',
  'query'
);
assert.ok(authorization.allowedHits.length > 0, 'expected Hamilton hit');

const hit = authorization.allowedHits[0];
const receiptId = 'qr_1ed9e401a2b3c4d5e6f70819';
const receiptBody = {
  version: 'openclaw-knolo-query-v1',
  receiptId,
  createdAt: '2026-12-20T00:00:00.000Z',
  imageId: 'skills',
  byteSha256,
  stateRoot: image.stateRoot,
  caller: { agentId: 'ledger-auditor-demo', runId: 'ledger-invariants-check' },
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
  recordDigest: core.digestDomain(
    'openclaw-query-receipt',
    core.canonicalCbor(receiptBody)
  ),
};

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-ledger-pack-verify-'));
try {
  const auditDir = path.join(tmp, 'audit');
  mkdirSync(auditDir, { recursive: true });
  writeFileSync(
    path.join(auditDir, `${receiptId}.json`),
    `${JSON.stringify(rawReceipt, null, 2)}\n`
  );

  const bundleOut = path.join(tmp, 'search.receipt.json');
  const exported = runCli(
    [
      'receipt',
      'export',
      receiptId,
      '--audit-dir',
      auditDir,
      '--policy',
      policyPath,
      '--redact',
    ],
    repo
  );
  assert.equal(exported.status, 0, exported.stderr);
  const exportedBundle = JSON.parse(exported.stdout);
  writeFileSync(bundleOut, `${JSON.stringify(exportedBundle, null, 2)}\n`);

  const verified = runCli(
    ['receipt', 'verify', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(verified.status, 0, verified.stderr);
  const verifyReport = JSON.parse(verified.stdout);
  assert.equal(verifyReport.ok, true);
  assert.equal(verifyReport.integrity, 'record-and-replay');
  assert.equal(verifyReport.redactedCaller, true);

  const cited = runCli(
    ['receipt', 'cite', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  assert.equal(citeReport.pack.byteSha256, byteSha256);
  assert.equal(citeReport.pack.stateRoot, image.stateRoot);

  // Tamper check 1: altering a replayed query plan term must fail verification.
  const tamperedReceiptPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedBundle.receipt.queryResult.plan.terms = ['nonexistentterm'];
  writeFileSync(
    tamperedReceiptPath,
    `${JSON.stringify(tamperedBundle, null, 2)}\n`
  );
  const tamperedReceipt = runCli(
    ['receipt', 'verify', tamperedReceiptPath, '--pack', imagePath],
    repo
  );
  assert.notEqual(
    tamperedReceipt.status,
    0,
    'tampered receipt must fail verify'
  );

  // Tamper check 2: flipping one byte of the pack image must fail verification.
  const tamperedPackPath = path.join(tmp, 'tampered-skills.v5');
  const flippedBytes = Uint8Array.from(bytes);
  flippedBytes[flippedBytes.length - 1] ^= 0x01;
  writeFileSync(tamperedPackPath, flippedBytes);
  const tamperedPack = runCli(
    ['receipt', 'verify', bundleOut, '--pack', tamperedPackPath],
    repo
  );
  assert.notEqual(
    tamperedPack.status,
    0,
    'tampered pack image must fail verify'
  );

  const tamperedSummary = {
    ok: false,
    tamperedReceipt: {
      exitCode: tamperedReceipt.status,
      error: (tamperedReceipt.stderr || '').trim(),
    },
    tamperedPack: {
      exitCode: tamperedPack.status,
      error: (tamperedPack.stderr || '').trim(),
    },
  };

  if (writeArtifacts) {
    copyFileSync(bundleOut, path.join(verifyDir, 'search.receipt.json'));
    writeFileSync(
      path.join(verifyDir, 'search.verify.json'),
      `${JSON.stringify(verifyReport, null, 2)}\n`
    );
    writeFileSync(
      path.join(verifyDir, 'search.cite.json'),
      `${JSON.stringify(citeReport, null, 2)}\n`
    );
    writeFileSync(
      path.join(verifyDir, 'search.verify-tampered.json'),
      `${JSON.stringify(tamperedSummary, null, 2)}\n`
    );
  } else {
    const committedReceipt = path.join(verifyDir, 'search.receipt.json');
    if (existsSync(committedReceipt)) {
      const committedVerify = runCli(
        ['receipt', 'verify', committedReceipt, '--pack', imagePath],
        repo
      );
      assert.equal(committedVerify.status, 0, committedVerify.stderr);
      assert.equal(JSON.parse(committedVerify.stdout).ok, true);
    }
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        oracle,
        byteSha256,
        stateRoot: image.stateRoot,
        bundleSha256: citeReport.bundleSha256,
        verifyOk: verifyReport.ok,
        tamperedReceiptRejected: tamperedReceipt.status !== 0,
        tamperedPackRejected: tamperedPack.status !== 0,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
