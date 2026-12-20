// Mount verification/skills.v5 locally, query across EVM/DeFi audit domains,
// export a redacted receipt bundle, verify with `knolo receipt verify`,
// cite with `knolo receipt cite`, and prove a tampered bundle fails verification.
// Usage:
//   node examples/evm-defi-security-pack/verify.mjs
//   node examples/evm-defi-security-pack/verify.mjs --write-artifacts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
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
const writeArtifacts = process.argv.includes('--write-artifacts');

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

const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const policy = JSON.parse(readFileSync(policyPath, 'utf8'));

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(image.stateRoot, pins.scopes.skills.stateRoot, 'stateRoot pin');

// Verify coverage across all six EVM/DeFi security modules.
const domainChecks = [
  ['FROM chunk SEARCH "ERC-4626" LIMIT 5', 'ERC-4626'],
  ['FROM chunk SEARCH "EIP-1153" LIMIT 5', 'EIP-1153'],
  ['FROM chunk SEARCH "latestRoundData" LIMIT 5', 'latestRoundData'],
  ['FROM chunk SEARCH "ERC-7201" LIMIT 5', 'ERC-7201'],
  ['FROM chunk SEARCH "forceApprove" LIMIT 5', 'forceApprove'],
  ['FROM chunk SEARCH "EIP-7702" LIMIT 5', 'EIP-7702'],
];
for (const [expr, label] of domainChecks) {
  const res = core.queryKnowledgeImageV5(image, expr);
  const auth = core.evaluateKnowledgeQueryPolicyV5(
    image,
    res,
    policy,
    'box:reader',
    'query'
  );
  assert.ok(
    auth.allowedHits.length > 0,
    `expected at least one authorized hit for ${label}`
  );
}

const expression = 'FROM chunk SEARCH "ERC-4626" LIMIT 5';
const queryResult = core.queryKnowledgeImageV5(image, expression);
const authorization = core.evaluateKnowledgeQueryPolicyV5(
  image,
  queryResult,
  policy,
  'box:reader',
  'query'
);
const hit = authorization.allowedHits[0];
const receiptId = 'qr_4626e1f2a3b4c5d60718293b';
const receiptBody = {
  version: 'openclaw-knolo-query-v1',
  receiptId,
  createdAt: '2026-12-20T12:00:00.000Z',
  imageId: 'skills',
  byteSha256,
  stateRoot: image.stateRoot,
  caller: { agentId: 'defi-auditor-demo', runId: 'evm-defi-security-check' },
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

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-evm-defi-verify-'));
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
      '--out',
      bundleOut,
    ],
    repo
  );
  assert.equal(exported.status, 0, exported.stderr);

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

  // Tamper check: mutating a replayed query term must fail verification.
  const tamperedPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedBundle.receipt.queryResult.plan.terms = ['nonexistentterm'];
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tampered = runCli(
    ['receipt', 'verify', tamperedPath, '--pack', imagePath],
    repo
  );
  assert.notEqual(tampered.status, 0, 'tampered bundle must fail verify');
  const tamperedReport = {
    ok: false,
    exitCode: tampered.status,
    error: (tampered.stderr || '').trim(),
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
      `${JSON.stringify(tamperedReport, null, 2)}\n`
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        domainsVerified: domainChecks.length,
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
