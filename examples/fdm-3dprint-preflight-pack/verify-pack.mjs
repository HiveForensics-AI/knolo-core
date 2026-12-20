// End-to-end deterministic build, MCP query, receipt verify/cite, tamper test, and preflight fixture tests.
// Usage: node examples/fdm-3dprint-preflight-pack/verify-pack.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluatePreflight } from './preflight.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const verDir = path.join(here, 'verification');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const packPath = path.join(verDir, 'skills.v5');
const policyPath = path.join(verDir, 'policy.json');
const pinsPath = path.join(verDir, 'pins.json');

const sha256File = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

function runNode(scriptPath, args = [], env = {}, allowFail = false) {
  const res = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  if (!allowFail && res.status !== 0) {
    throw new Error(`${path.basename(scriptPath)} failed (${res.status}):\n${res.stdout}\n${res.stderr}`);
  }
  return res;
}

// 1. Verify preflight evaluator on both synthetic fixtures
const passJob = JSON.parse(readFileSync(path.join(here, 'fixtures/pass-fluted-desk-cup.json'), 'utf8'));
const passRes = evaluatePreflight(passJob);
assert.equal(passRes.decision, 'PASS', `Expected PASS, got ${JSON.stringify(passRes)}`);
assert.equal(passRes.findings.length, 0);

const failJob = JSON.parse(readFileSync(path.join(here, 'fixtures/fail-thin-abs-bracket.json'), 'utf8'));
const failRes = evaluatePreflight(failJob);
assert.equal(failRes.decision, 'REJECT', `Expected REJECT, got ${JSON.stringify(failRes)}`);
const gates = new Set(failRes.findings.map((f) => f.gate));
for (const expectedGate of ['overhang', 'bridge', 'wall-thickness', 'clearance', 'material-enclosure', 'anisotropy', 'stability']) {
  assert.ok(gates.has(expectedGate), `Missing expected gate: ${expectedGate}`);
}
console.log('1. Preflight evaluator fixture tests PASSED (PASS=0 findings, REJECT=7 findings across all 5 gates).');

// 2. Verify committed skills.v5 matches pins.json and rebuilds deterministically
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const pinEntry = pins.scopes?.skills || pins.skills || pins.packs?.skills || Object.values(pins)[0];
const expectedSha = pinEntry.sha256 || pinEntry.byteSha256;
const expectedRoot = pinEntry.stateRoot;
assert.equal(sha256File(packPath), expectedSha, 'Committed skills.v5 SHA-256 does not match pins.json');

const tmpBase = path.join(os.tmpdir(), `knolo-fdm-verify-${Date.now()}`);
mkdirSync(tmpBase, { recursive: true });
try {
  // Deterministic byte-for-byte rebuild check into isolated publisher home & export dir
  const pub2 = path.join(tmpBase, 'pub2');
  const export2 = path.join(tmpBase, 'export2');
  const prevBytes = readFileSync(packPath);
  runNode(path.join(here, 'build.mjs'), [], { KNOLO_PACK_PUBLISHER: pub2, KNOLO_PACK_OUT: export2 });
  const rebuiltBytes = readFileSync(path.join(export2, 'skills.v5'));
  assert.ok(prevBytes.equals(rebuiltBytes), 'Deterministic rebuild produced different bytes!');
  console.log(`2. Deterministic rebuild PASSED (sha256=${expectedSha}, bytes=${rebuiltBytes.length}).`);

  // 3. Mount copied image over stdio @knolo/mcp and execute live query
  const copiedPack = path.join(tmpBase, 'skills-copy.v5');
  const auditDir = path.join(tmpBase, 'audit');
  mkdirSync(auditDir, { recursive: true });
  copyFileSync(packPath, copiedPack);
  const mcpCfgPath = path.join(tmpBase, 'knolo-mcp.json');
  writeFileSync(
    mcpCfgPath,
    JSON.stringify(
      {
        agentId: 'pack-reader',
        auditDir,
        mounts: [
          {
            id: 'skills',
            path: copiedPack,
            sha256: expectedSha,
            stateRoot: expectedRoot,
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

  const qRes = runNode(path.join(here, 'query.mjs'), ['ABS enclosed'], {
    KNOLO_MCP_CONFIG: mcpCfgPath,
  });
  const qJson = JSON.parse(qRes.stdout);
  assert.ok(qJson.hitCount >= 1, `Expected >=1 MCP search hit, got: ${qRes.stdout}`);
  assert.ok(qJson.receiptId.startsWith('qr_'), 'Expected qr_ receiptId');
  console.log(`3. Stdio MCP query PASSED (hits=${qJson.hitCount}, receiptId=${qJson.receiptId}).`);

  // 4. Export redacted portable receipt, verify, and cite via @knolo/cli
  const refresh = process.argv.includes('--refresh');
  const receiptOut = refresh ? path.join(verDir, 'search.receipt.json') : path.join(tmpBase, 'search.receipt.json');
  const verifyOut = refresh ? path.join(verDir, 'search.verify.json') : path.join(tmpBase, 'search.verify.json');
  const citeOut = refresh ? path.join(verDir, 'verified-answer.json') : path.join(tmpBase, 'verified-answer.json');
  if (refresh) {
    rmSync(receiptOut, { force: true });
    rmSync(citeOut, { force: true });
  }

  runNode(cliBin, ['receipt', 'export', qJson.receiptId, '--config', mcpCfgPath, '--redact', '--out', receiptOut]);
  const vRes = runNode(cliBin, ['receipt', 'verify', receiptOut, '--pack', packPath]);
  const vJson = JSON.parse(vRes.stdout);
  assert.equal(vJson.ok, true);
  assert.equal(vJson.byteSha256, expectedSha);
  assert.equal(vJson.stateRoot, expectedRoot);
  assert.equal(vJson.redactedCaller, true);
  writeFileSync(verifyOut, JSON.stringify(vJson, null, 2) + '\n', 'utf8');

  runNode(cliBin, ['receipt', 'cite', receiptOut, '--pack', packPath, '--out', citeOut]);
  const cJson = JSON.parse(readFileSync(citeOut, 'utf8'));
  assert.equal(cJson.pack.byteSha256, expectedSha);
  assert.equal(cJson.pack.stateRoot, expectedRoot);

  if (!refresh) {
    // Also verify the committed receipt bundle matches the committed image
    const committedVerify = JSON.parse(
      runNode(cliBin, ['receipt', 'verify', path.join(verDir, 'search.receipt.json'), '--pack', packPath]).stdout
    );
    assert.equal(committedVerify.ok, true);
    assert.equal(committedVerify.byteSha256, expectedSha);
    assert.equal(committedVerify.stateRoot, expectedRoot);
  }
  console.log('4. Receipt export, verify, and cite PASSED.');

  // 5. Tamper test: flip 1 byte on disposable copy and confirm rejection
  const tamperedPack = path.join(tmpBase, 'skills-tampered.v5');
  const tamperedBytes = Buffer.from(readFileSync(packPath));
  tamperedBytes[tamperedBytes.length - 1] ^= 0x01;
  writeFileSync(tamperedPack, tamperedBytes);
  const tRes = runNode(cliBin, ['receipt', 'verify', receiptOut, '--pack', tamperedPack], {}, true);
  assert.notEqual(tRes.status, 0, 'Tampered image MUST fail verification!');
  const tamperMsg = (tRes.stderr || tRes.stdout).trim();
  if (refresh) {
    writeFileSync(path.join(verDir, 'search.verify-tampered.txt'), tamperMsg + '\n', 'utf8');
    writeFileSync(
      path.join(verDir, 'preflight-sample-output.json'),
      JSON.stringify({ passExample: passRes, rejectExample: failRes }, null, 2) + '\n',
      'utf8'
    );
  }
  console.log(`5. Tamper rejection PASSED (${tamperMsg}).`);
  console.log('ALL FDM 3D-PRINTING PREFLIGHT PACK CHECKS PASSED!');
} finally {
  rmSync(tmpBase, { recursive: true, force: true });
}
