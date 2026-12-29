// End-to-end offline verification for the TLS/mTLS & X.509 Certificate Rotation pack:
// build -> mount -> MCP stdio query -> receipt export -> receipt verify -> tamper refusal -> receipt cite.
// Usage: node examples/tls-mtls-cert-rotation-pack/verify.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const exportDir = path.join(here, 'verification');
const work = path.join(os.tmpdir(), `knolo-tls-mtls-verify-${process.pid}`);
const mcpConfig = path.join(work, 'knolo-mcp-shared.json');

function run(script, args, env = {}, expectOk = true) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, HOME: work, USERPROFILE: work, ...env },
  });
  if (expectOk && result.status !== 0) {
    throw new Error(
      `${path.basename(script)} ${args[0] ?? ''} exited ${result.status}\n${result.stderr}\n${result.stdout}`
    );
  }
  return result;
}

try {
  mkdirSync(work, { recursive: true });
  const publisher = path.join(work, 'publisher');
  run(path.join(here, 'build.mjs'), [], { KNOLO_PACK_PUBLISHER: publisher });

  const imagePath = path.join(exportDir, 'skills.v5');
  const reportPath = path.join(exportDir, 'export-report.json');
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  const skillsImg = report.images?.find((img) => img.scope === 'skills');
  assert.ok(
    skillsImg?.sha256 && skillsImg?.stateRoot,
    `Missing skills image in export-report.json`
  );
  // Sanitize host-local path in export-report.json for portable repo storage.
  for (const img of report.images) {
    if (img.scope === 'skills') img.path = 'verification/skills.v5';
  }
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  const publisherPinsPath = path.join(publisher, '.knolo/box/pins.json');
  const pins = JSON.parse(readFileSync(publisherPinsPath, 'utf8'));
  writeFileSync(
    path.join(exportDir, 'pins.json'),
    `${JSON.stringify(pins, null, 2)}\n`,
    'utf8'
  );

  const policyPath = path.join(exportDir, 'policy.json');
  writeFileSync(
    policyPath,
    `${JSON.stringify(
      {
        version: 1,
        default: 'deny',
        rules: [
          {
            effect: 'allow',
            action: 'query',
            principal: 'box:reader',
            kind: 'chunk',
          },
          {
            effect: 'allow',
            action: 'read',
            principal: 'box:reader',
            kind: 'chunk',
          },
        ],
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  const auditDir = path.join(work, 'audit');
  mkdirSync(auditDir, { recursive: true });
  writeFileSync(
    mcpConfig,
    `${JSON.stringify(
      {
        agentId: 'pack-reader',
        auditDir,
        mounts: [
          {
            id: 'skills',
            path: imagePath,
            sha256: skillsImg.sha256,
            stateRoot: skillsImg.stateRoot,
            policyPath,
            agents: ['pack-reader'],
            principal: 'box:reader',
          },
        ],
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  const queryOut = run(path.join(here, 'query.mjs'), ['dual trust bundle'], {
    KNOLO_MCP_CONFIG: mcpConfig,
  }).stdout;
  const queryJson = JSON.parse(queryOut);
  assert.ok(queryJson.hitCount >= 1, 'Expected at least one hit');
  assert.ok(queryJson.receiptId.startsWith('qr_'), 'Expected qr_ receipt id');

  const receiptBundlePath = path.join(exportDir, 'search.receipt.json');
  rmSync(receiptBundlePath, { force: true });
  run(cliBin, [
    'receipt',
    'export',
    queryJson.receiptId,
    '--config',
    mcpConfig,
    '--redact',
    '--out',
    receiptBundlePath,
  ]);

  const verifyOk = run(cliBin, [
    'receipt',
    'verify',
    receiptBundlePath,
    '--pack',
    imagePath,
  ]).stdout;
  const verifyJson = JSON.parse(verifyOk);
  assert.equal(verifyJson.ok, true, 'Expected receipt verify to pass');
  writeFileSync(
    path.join(exportDir, 'search.verify.json'),
    `${JSON.stringify(verifyJson, null, 2)}\n`,
    'utf8'
  );

  // Tamper test: alter the pinned stateRoot in a temporary copy and confirm fail-closed refusal.
  const tamperedPath = path.join(work, 'tampered.receipt.json');
  const tampered = JSON.parse(readFileSync(receiptBundlePath, 'utf8'));
  tampered.receipt.stateRoot = `sha256-${'0'.repeat(64)}`;
  writeFileSync(tamperedPath, `${JSON.stringify(tampered, null, 2)}\n`, 'utf8');
  const verifyTampered = run(
    cliBin,
    ['receipt', 'verify', tamperedPath, '--pack', imagePath],
    {},
    false
  );
  assert.notEqual(
    verifyTampered.status,
    0,
    'Expected tampered receipt verify to fail closed'
  );
  const tamperedOut =
    verifyTampered.stdout.trim() || verifyTampered.stderr.trim();
  writeFileSync(
    path.join(exportDir, 'search.verify-tampered.json'),
    `${tamperedOut}\n`,
    'utf8'
  );

  const verifiedAnswerPath = path.join(exportDir, 'verified-answer.json');
  rmSync(verifiedAnswerPath, { force: true });
  const citeOut = run(cliBin, [
    'receipt',
    'cite',
    receiptBundlePath,
    '--pack',
    imagePath,
    '--out',
    verifiedAnswerPath,
  ]).stdout;
  writeFileSync(
    path.join(exportDir, 'search.cite.json'),
    `${citeOut.trim()}\n`,
    'utf8'
  );

  console.log('VERIFIED OK:', {
    sha256: skillsImg.sha256,
    stateRoot: skillsImg.stateRoot,
    bytes: skillsImg.bytes,
    chunks: skillsImg.chunks,
    receiptId: queryJson.receiptId,
    hitCount: queryJson.hitCount,
    verifyOk: verifyJson.ok,
    tamperedExit: verifyTampered.status,
  });
} finally {
  rmSync(work, { recursive: true, force: true });
}
