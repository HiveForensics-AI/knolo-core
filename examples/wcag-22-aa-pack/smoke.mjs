// Offline, cross-platform smoke test for the WCAG 2.2 AA knowledge pack.
// Usage: node --test examples/wcag-22-aa-pack/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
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
const buildScript = path.join(here, 'build.mjs');
const queryScript = path.join(here, 'query.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const verificationDir = path.join(here, 'verification');
const committedImage = path.join(verificationDir, 'skills.v5');
const committedPinsPath = path.join(verificationDir, 'pins.json');
const committedPolicyPath = path.join(verificationDir, 'policy.json');
const committedReceiptPath = path.join(verificationDir, 'search.receipt.json');
const committedVerifyPath = path.join(verificationDir, 'search.verify.json');
const committedAnswerPath = path.join(verificationDir, 'verified-answer.json');

const RM_OPTIONS = {
  recursive: true,
  force: true,
  maxRetries: 5,
  retryDelay: 100,
};

function collectTextFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTextFiles(fullPath));
    } else if (!entry.name.endsWith('.v5')) {
      files.push(fullPath);
    }
  }
  return files;
}

function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function runNode(args, env = {}) {
  return spawnSync(process.execPath, args, {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
}

test('rebuild reproduces committed skills.v5 byte-for-byte with LF sources', () => {
  const textFiles = collectTextFiles(here);
  assert.ok(
    textFiles.length >= 16,
    `expected at least 16 text files under pack, found ${textFiles.length}`
  );
  for (const filePath of textFiles) {
    const bytes = readFileSync(filePath);
    assert.equal(
      bytes.includes(13),
      false,
      `${path.relative(here, filePath)} must use LF line endings`
    );
  }

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-wcag-rebuild-'));
  try {
    const publisher = path.join(tmp, 'publisher');
    const outDir = path.join(tmp, 'out');
    const rebuilt = runNode([buildScript], {
      KNOLO_PACK_PUBLISHER: publisher,
      KNOLO_PACK_OUT: outDir,
    });
    assert.equal(
      rebuilt.status,
      0,
      `build.mjs failed:\n${rebuilt.stdout}\n${rebuilt.stderr}`
    );

    const committedBytes = readFileSync(committedImage);
    const rebuiltBytes = readFileSync(path.join(outDir, 'skills.v5'));
    const committedPins = JSON.parse(readFileSync(committedPinsPath, 'utf8'));
    const rebuiltPins = JSON.parse(
      readFileSync(path.join(outDir, 'pins.json'), 'utf8')
    );
    const exportReport = JSON.parse(
      readFileSync(path.join(outDir, 'export-report.json'), 'utf8')
    );

    assert.equal(exportReport.ok, true);
    assert.equal(exportReport.license, 'Apache-2.0');
    assert.deepEqual(exportReport.findings, []);
    assert.deepEqual(exportReport.overrides, []);

    const committedDigest = sha256Hex(committedBytes);
    const rebuiltDigest = sha256Hex(rebuiltBytes);

    assert.equal(committedDigest, committedPins.scopes.skills.sha256);
    assert.equal(rebuiltDigest, committedDigest);
    assert.equal(
      Buffer.compare(rebuiltBytes, committedBytes),
      0,
      'rebuilt skills.v5 must match committed verification/skills.v5 byte-for-byte'
    );
    assert.equal(
      rebuiltPins.scopes.skills.stateRoot,
      committedPins.scopes.skills.stateRoot
    );
    assert.equal(
      rebuiltPins.scopes.skills.sourceDigest,
      committedPins.scopes.skills.sourceDigest
    );
  } finally {
    rmSync(tmp, RM_OPTIONS);
  }
});

test('mount via @knolo/mcp, query, export/verify/cite receipt, and reject 1-byte tamper', () => {
  const pins = JSON.parse(readFileSync(committedPinsPath, 'utf8'));
  const expectedSha256 = pins.scopes.skills.sha256;
  const expectedStateRoot = pins.scopes.skills.stateRoot;

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-wcag-smoke-'));
  try {
    const auditDir = path.join(tmp, 'audit');
    mkdirSync(auditDir, { recursive: true });
    const mcpConfigPath = path.join(tmp, 'knolo-mcp.json');
    const mcpConfig = {
      agentId: 'wcag-smoke-reader',
      auditDir,
      mounts: [
        {
          id: 'skills',
          path: committedImage,
          sha256: expectedSha256,
          stateRoot: expectedStateRoot,
          policyPath: committedPolicyPath,
          agents: ['wcag-smoke-reader'],
          principal: 'box:reader',
        },
      ],
    };
    writeFileSync(mcpConfigPath, `${JSON.stringify(mcpConfig, null, 2)}\n`);

    // Query 1: SC 2.4.11 focus not obscured
    const focusSearch = runNode([queryScript, 'focus not obscured'], {
      KNOLO_MCP_CONFIG: mcpConfigPath,
    });
    assert.equal(
      focusSearch.status,
      0,
      `query.mjs failed:\n${focusSearch.stdout}\n${focusSearch.stderr}`
    );
    const focusResult = JSON.parse(focusSearch.stdout);
    assert.equal(focusResult.query, 'focus not obscured');
    assert.ok(focusResult.hitCount >= 1, 'expected at least one focus hit');
    assert.ok(focusResult.paths.length >= 1, 'expected hit paths');
    assert.match(focusResult.receiptId, /^qr_/);

    // Query 2: SC 2.5.8 24x24 target size
    const targetSearch = runNode([queryScript, '24x24 target size'], {
      KNOLO_MCP_CONFIG: mcpConfigPath,
    });
    assert.equal(
      targetSearch.status,
      0,
      `query.mjs target-size failed:\n${targetSearch.stdout}\n${targetSearch.stderr}`
    );
    const targetResult = JSON.parse(targetSearch.stdout);
    assert.ok(
      targetResult.hitCount >= 1,
      'expected at least one 24x24 target size hit'
    );
    assert.match(targetResult.receiptId, /^qr_/);

    // Export redacted receipt bundle
    const bundlePath = path.join(tmp, 'search.receipt.json');
    const exported = runNode([
      cliBin,
      'receipt',
      'export',
      focusResult.receiptId,
      '--config',
      mcpConfigPath,
      '--redact',
      '--out',
      bundlePath,
    ]);
    assert.equal(exported.status, 0, exported.stderr);

    // Verify receipt bundle against committed pack
    const verified = runNode([
      cliBin,
      'receipt',
      'verify',
      bundlePath,
      '--pack',
      committedImage,
    ]);
    assert.equal(verified.status, 0, verified.stderr);
    const verifyReport = JSON.parse(verified.stdout);
    assert.equal(verifyReport.ok, true);
    assert.equal(verifyReport.version, 'knolo-receipt-bundle-v1');
    assert.equal(verifyReport.type, 'openclaw-knolo-query-v1');
    assert.equal(verifyReport.receiptId, focusResult.receiptId);
    assert.equal(verifyReport.byteSha256, expectedSha256);
    assert.equal(verifyReport.stateRoot, expectedStateRoot);
    assert.equal(verifyReport.principal, 'box:reader');
    assert.equal(verifyReport.redactedCaller, true);
    assert.equal(verifyReport.integrity, 'record-and-replay');
    assert.equal(verifyReport.decision, 'allow');

    // Cite verified answer
    const citePath = path.join(tmp, 'verified-answer.json');
    const cited = runNode([
      cliBin,
      'receipt',
      'cite',
      bundlePath,
      '--pack',
      committedImage,
      '--out',
      citePath,
    ]);
    assert.equal(cited.status, 0, cited.stderr);
    const citeReport = JSON.parse(readFileSync(citePath, 'utf8'));
    assert.equal(citeReport.version, 'knolo-verified-answer-v1');
    assert.match(citeReport.bundleSha256, /^sha256-[0-9a-f]{64}$/);
    assert.equal(citeReport.pack.byteSha256, expectedSha256);
    assert.equal(citeReport.pack.stateRoot, expectedStateRoot);

    // Tamper check 1: flipping 1 byte inside receipt bundle resultRoot must fail cleanly
    const bundleBytes = Buffer.from(readFileSync(bundlePath));
    const rootMarker = Buffer.from('"resultRoot": "sha256-');
    const markerIdx = bundleBytes.indexOf(rootMarker);
    assert.notEqual(markerIdx, -1, 'expected resultRoot in receipt bundle');
    const byteIdx = markerIdx + rootMarker.length;
    const tamperedBundleBytes = Buffer.from(bundleBytes);
    tamperedBundleBytes[byteIdx] =
      tamperedBundleBytes[byteIdx] === 0x61 ? 0x62 : 0x61; // flip 1 hex byte ('a' <-> 'b')
    const tamperedBundlePath = path.join(tmp, 'tampered.receipt.json');
    writeFileSync(tamperedBundlePath, tamperedBundleBytes);

    const tamperedBundleVerify = runNode([
      cliBin,
      'receipt',
      'verify',
      tamperedBundlePath,
      '--pack',
      committedImage,
    ]);
    assert.notEqual(
      tamperedBundleVerify.status,
      0,
      '1-byte tampered receipt bundle must fail verify'
    );
    assert.match(tamperedBundleVerify.stderr, /mismatch/i);

    // Tamper check 2: flipping 1 byte of a copy of skills.v5 must fail cleanly
    const tamperedPackBytes = Buffer.from(readFileSync(committedImage));
    tamperedPackBytes[tamperedPackBytes.length - 1] ^= 0x01;
    const tamperedPackPath = path.join(tmp, 'tampered.v5');
    writeFileSync(tamperedPackPath, tamperedPackBytes);

    const tamperedPackVerify = runNode([
      cliBin,
      'receipt',
      'verify',
      bundlePath,
      '--pack',
      tamperedPackPath,
    ]);
    assert.notEqual(
      tamperedPackVerify.status,
      0,
      '1-byte tampered pack must fail verify'
    );
    assert.match(
      tamperedPackVerify.stderr,
      /Receipt bundle pack byte digest mismatch/i
    );

    // Committed verification artifacts stay valid against verification/skills.v5
    const committedVerify = runNode([
      cliBin,
      'receipt',
      'verify',
      committedReceiptPath,
      '--pack',
      committedImage,
    ]);
    assert.equal(committedVerify.status, 0, committedVerify.stderr);
    const committedVerifyJson = JSON.parse(committedVerify.stdout);
    assert.equal(committedVerifyJson.ok, true);
    assert.equal(committedVerifyJson.byteSha256, expectedSha256);
    assert.equal(committedVerifyJson.stateRoot, expectedStateRoot);
    assert.equal(committedVerifyJson.redactedCaller, true);
    assert.equal(committedVerifyJson.decision, 'allow');
    assert.deepEqual(
      committedVerifyJson,
      JSON.parse(readFileSync(committedVerifyPath, 'utf8'))
    );

    const committedCite = runNode([
      cliBin,
      'receipt',
      'cite',
      committedReceiptPath,
      '--pack',
      committedImage,
    ]);
    assert.equal(committedCite.status, 0, committedCite.stderr);
    assert.deepEqual(
      JSON.parse(committedCite.stdout),
      JSON.parse(readFileSync(committedAnswerPath, 'utf8'))
    );
  } finally {
    rmSync(tmp, RM_OPTIONS);
  }
});
