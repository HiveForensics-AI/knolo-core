// Mount verification/skills.v5 locally, query multiple WAL recovery topics,
// export a redacted receipt bundle, verify it with `knolo receipt verify`,
// cite it with `knolo receipt cite`, and confirm tampered bundles and tampered
// image bytes both fail verification.
// Usage: node examples/sqlite-wal-recovery-pack/verify.mjs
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
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');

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

// Sanity-check retrieval coverage across distinct operational failure modes.
for (const probe of ['SQLITE_BUSY_SNAPSHOT', 'VACUUM', 'integrity_check']) {
  const probeRes = core.queryKnowledgeImageV5(
    image,
    `FROM chunk SEARCH "${probe}" LIMIT 3`
  );
  assert.ok(probeRes.hits.length > 0, `expected hits for ${probe}`);
}

const expression = 'FROM chunk SEARCH "SQLITE_BUSY_SNAPSHOT" LIMIT 5';
const queryResult = core.queryKnowledgeImageV5(image, expression);
const authorization = core.evaluateKnowledgeQueryPolicyV5(
  image,
  queryResult,
  policy,
  'box:reader',
  'query'
);
assert.ok(
  authorization.allowedHits.length > 0,
  'expected SQLITE_BUSY_SNAPSHOT hit'
);

const hit = authorization.allowedHits[0];
const receiptId = 'qr_517e0a1b2c3d4e5f60718294';
const receiptBody = {
  version: 'openclaw-knolo-query-v1',
  receiptId,
  createdAt: '2026-12-12T06:40:00.000Z',
  imageId: 'skills',
  byteSha256,
  stateRoot: image.stateRoot,
  caller: { agentId: 'sqlite-ops-demo', runId: 'wal-busy-snapshot-check' },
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

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-sqlite-wal-verify-'));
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

  // Tamper check 1: altering a replayed query plan term must fail verification.
  const tamperedPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedBundle.receipt.queryResult.plan.terms = ['nonexistentterm'];
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tampered = runCli(
    ['receipt', 'verify', tamperedPath, '--pack', imagePath],
    repo
  );
  assert.notEqual(tampered.status, 0, 'tampered bundle must fail verify');

  // Tamper check 2: flipping a byte in the mounted pack must fail verification.
  const tamperedImagePath = path.join(tmp, 'tampered.v5');
  const badBytes = Buffer.from(bytes);
  badBytes[badBytes.length - 1] ^= 0xff;
  writeFileSync(tamperedImagePath, badBytes);
  const badPack = runCli(
    ['receipt', 'verify', bundleOut, '--pack', tamperedImagePath],
    repo
  );
  assert.notEqual(badPack.status, 0, 'tampered pack bytes must fail verify');

  if (process.env.KNOLO_WRITE_COMMITTED_RECEIPT === '1') {
    writeFileSync(
      path.join(verifyDir, 'search.receipt.json'),
      readFileSync(bundleOut)
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        byteSha256,
        stateRoot: image.stateRoot,
        chunks: image.objects.length,
        bytes: bytes.length,
        bundleSha256: citeReport.bundleSha256,
        verifyReport,
        citeReport,
        tamperedBundleRejected: tampered.status !== 0,
        tamperedPackRejected: badPack.status !== 0,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
