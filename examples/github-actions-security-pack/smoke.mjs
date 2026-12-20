// End-to-end offline smoke test for the GitHub Actions Security Knowledge Pack.
// Verifies committed pins, committed receipt verify/cite, 1-bit tamper rejection,
// and a live stdio MCP search -> knolo receipt export --redact -> verify -> cite roundtrip.
// Usage: node examples/github-actions-security-pack/smoke.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const queryScript = path.join(here, 'query.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const committedReceiptPath = path.join(verifyDir, 'search.receipt.json');
const committedVerifyPath = path.join(verifyDir, 'search.verify.json');
const committedCitePath = path.join(verifyDir, 'search.cite.json');

function runNode(scriptPath, args, env = {}, allowFail = false) {
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  if (!allowFail && result.status !== 0) {
    throw new Error(
      `${path.basename(scriptPath)} ${args.join(' ')} exited ${result.status}\n${result.stderr || result.stdout}`
    );
  }
  return result;
}

const tempDir = mkdtempSync(
  path.join(os.tmpdir(), 'knolo-gha-security-smoke-')
);
try {
  // 1. Check committed image bytes against pins.json and knolo verify.
  const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
  const imageBytes = readFileSync(imagePath);
  const actualSha256 = createHash('sha256').update(imageBytes).digest('hex');
  assert.equal(
    actualSha256,
    pins.scopes.skills.sha256,
    'skills.v5 sha256 pin mismatch'
  );

  const imageVerify = JSON.parse(runNode(cliBin, ['verify', imagePath]).stdout);
  assert.equal(imageVerify.verified, true);
  assert.equal(imageVerify.stateRoot, pins.scopes.skills.stateRoot);

  // 2. Replay knolo receipt verify and cite on the committed receipt bundle.
  const committedVerify = JSON.parse(
    runNode(cliBin, [
      'receipt',
      'verify',
      committedReceiptPath,
      '--pack',
      imagePath,
    ]).stdout
  );
  const expectedVerify = JSON.parse(readFileSync(committedVerifyPath, 'utf8'));
  assert.deepEqual(committedVerify, expectedVerify);
  assert.equal(committedVerify.ok, true);
  assert.equal(committedVerify.redactedCaller, true);

  const committedCite = JSON.parse(
    runNode(cliBin, [
      'receipt',
      'cite',
      committedReceiptPath,
      '--pack',
      imagePath,
    ]).stdout
  );
  const expectedCite = JSON.parse(readFileSync(committedCitePath, 'utf8'));
  assert.deepEqual(committedCite, expectedCite);
  assert.equal(committedCite.version, 'knolo-verified-answer-v1');

  // 3. Confirm a 1-bit modification to the image fails receipt verification closed.
  const tamperedPath = path.join(tempDir, 'tampered.v5');
  const tamperedBytes = Buffer.from(imageBytes);
  tamperedBytes[tamperedBytes.length - 1] ^= 0x01;
  writeFileSync(tamperedPath, tamperedBytes);
  const tamperResult = runNode(
    cliBin,
    ['receipt', 'verify', committedReceiptPath, '--pack', tamperedPath],
    {},
    true
  );
  assert.notEqual(
    tamperResult.status,
    0,
    'tampered image must fail receipt verify'
  );

  // 4. Run a live stdio MCP query, export a fresh redacted receipt, verify and cite it.
  const auditDir = path.join(tempDir, 'audit');
  const configPath = path.join(tempDir, 'knolo-mcp.json');
  writeFileSync(
    configPath,
    `${JSON.stringify(
      {
        agentId: 'pack-reader',
        auditDir,
        mounts: [
          {
            id: 'skills',
            path: imagePath,
            sha256: pins.scopes.skills.sha256,
            stateRoot: pins.scopes.skills.stateRoot,
            policyPath,
            agents: ['pack-reader'],
            principal: 'box:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  const liveQuery = JSON.parse(
    runNode(queryScript, ['persist-credentials 40-character SHA'], {
      KNOLO_MCP_CONFIG: configPath,
    }).stdout
  );
  assert.ok(
    liveQuery.paths.length >= 1,
    'live MCP query should return at least one hit'
  );
  assert.match(liveQuery.receiptId, /^qr_[a-f0-9]{24}$/);

  const liveReceiptPath = path.join(tempDir, 'live.receipt.json');
  runNode(cliBin, [
    'receipt',
    'export',
    liveQuery.receiptId,
    '--config',
    configPath,
    '--redact',
    '--out',
    liveReceiptPath,
  ]);
  const liveVerify = JSON.parse(
    runNode(cliBin, ['receipt', 'verify', liveReceiptPath, '--pack', imagePath])
      .stdout
  );
  assert.equal(liveVerify.ok, true);
  assert.equal(liveVerify.byteSha256, pins.scopes.skills.sha256);
  assert.equal(liveVerify.stateRoot, pins.scopes.skills.stateRoot);
  assert.equal(liveVerify.redactedCaller, true);

  const liveCite = JSON.parse(
    runNode(cliBin, ['receipt', 'cite', liveReceiptPath, '--pack', imagePath])
      .stdout
  );
  assert.equal(liveCite.version, 'knolo-verified-answer-v1');
  assert.equal(liveCite.pack.byteSha256, pins.scopes.skills.sha256);
  assert.equal(liveCite.pack.stateRoot, pins.scopes.skills.stateRoot);

  console.log('github-actions-security-pack smoke passed.');
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
