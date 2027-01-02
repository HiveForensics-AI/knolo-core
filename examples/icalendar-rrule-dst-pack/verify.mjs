// Verify the RFC 5545 iCalendar RRULE & DST Recurrence Traps Pack offline:
// 1. Checks SHA-256, stateRoot, V5 verification, and publish check (0 findings).
// 2. Queries all 5 skills under box:reader policy.
// 3. Verifies and cites the committed redacted receipt bundle.
// 4. Drives workspace @knolo/mcp over stdio against the pinned skills.v5 image.
// 5. Confirms both a mutated receipt bundle and a 1-byte tampered image fail closed.
// Usage: node examples/icalendar-rrule-dst-pack/verify.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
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
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const receiptPath = path.join(verifyDir, 'search.receipt.json');

const core = await import(
  pathToFileURL(path.join(repo, 'packages/core/dist/index.js')).href
);

function runCli(args, cwd = repo) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

// 1. Pin, integrity, and publish safety checks.
const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const policy = JSON.parse(readFileSync(policyPath, 'utf8'));

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(image.stateRoot, pins.scopes.skills.stateRoot, 'stateRoot pin');

const publishReport = core.checkKnowledgePublishV5(bytes, {
  license: 'Apache-2.0',
});
assert.equal(publishReport.ok, true, 'publish check must pass');
assert.deepEqual(
  publishReport.findings,
  [],
  'publish check must report 0 findings'
);

// 2. Verify all 5 skills are retrievable under box:reader policy.
for (const term of [
  'nonexistent',
  'UNTIL',
  'BYMONTHDAY',
  'THISANDFUTURE',
  'WKST',
]) {
  const qr = core.queryKnowledgeImageV5(
    image,
    `FROM chunk SEARCH ${JSON.stringify(term)} LIMIT 5`
  );
  const auth = core.evaluateKnowledgeQueryPolicyV5(
    image,
    qr,
    policy,
    'box:reader',
    'query'
  );
  assert.ok(
    auth.allowedHits.length >= 1,
    `expected at least 1 authorized hit for "${term}"`
  );
}

// 3. Verify and cite the committed redacted portable receipt bundle.
const verified = runCli([
  'receipt',
  'verify',
  receiptPath,
  '--pack',
  imagePath,
]);
assert.equal(verified.status, 0, verified.stderr);
const verifyReport = JSON.parse(verified.stdout);
assert.equal(verifyReport.ok, true);
assert.equal(verifyReport.integrity, 'record-and-replay');
assert.equal(verifyReport.redactedCaller, true);
assert.equal(verifyReport.byteSha256, byteSha256);
assert.equal(verifyReport.stateRoot, image.stateRoot);

const cited = runCli(['receipt', 'cite', receiptPath, '--pack', imagePath]);
assert.equal(cited.status, 0, cited.stderr);
const citeReport = JSON.parse(cited.stdout);
assert.equal(citeReport.version, 'knolo-verified-answer-v1');
assert.equal(citeReport.pack.byteSha256, byteSha256);
assert.equal(citeReport.pack.stateRoot, image.stateRoot);

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-ical-verify-'));
try {
  // 4. Drive workspace @knolo/mcp over stdio against the pinned skills.v5 image.
  const auditDir = path.join(tmp, 'audit');
  mkdirSync(auditDir, { recursive: true });
  const mcpConfigPath = path.join(tmp, 'knolo-mcp.json');
  writeFileSync(
    mcpConfigPath,
    `${JSON.stringify(
      {
        agentId: 'ical-verifier',
        auditDir,
        mounts: [
          {
            id: 'icalendar-rrule-dst',
            path: imagePath,
            sha256: byteSha256,
            stateRoot: image.stateRoot,
            policyPath,
            agents: ['ical-verifier'],
            principal: 'box:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  const child = spawn(process.execPath, [mcpBin, '--config', mcpConfigPath], {
    cwd: repo,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdoutBuf = '';
  let stderrBuf = '';
  let childExited = false;
  let childFailure = null;
  const messages = [];
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) continue;
      try {
        messages.push(JSON.parse(trimmed));
      } catch {
        // Ignore non-JSON diagnostic lines starting with '{'.
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });
  child.once('error', (err) => {
    childFailure = err;
    childExited = true;
  });
  child.once('exit', () => {
    childExited = true;
  });

  const send = (payload) => child.stdin.write(`${JSON.stringify(payload)}\n`);
  const waitForId = (id, timeoutMs = 30000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (childExited) {
          clearInterval(timer);
          reject(
            new Error(
              `MCP exited before response id=${id}. error=${childFailure?.message ?? ''} stderr=${stderrBuf}`
            )
          );
          return;
        }
        if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(
              `Timed out waiting for MCP response id=${id}. stderr=${stderrBuf}`
            )
          );
        }
      }, 20);
    });

  let mcpReceiptId;
  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'ical-verify', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'knolo_verify',
        arguments: { imageId: 'icalendar-rrule-dst' },
      },
    });
    const mcpVerify = await waitForId(2);
    assert.ok(!mcpVerify.error && !mcpVerify.result?.isError);
    const verifyPayload = JSON.parse(
      (mcpVerify.result?.content ?? []).map((item) => item.text ?? '').join('')
    );
    const verifiedMount = verifyPayload.results?.find(
      (item) => item.imageId === 'icalendar-rrule-dst'
    );
    assert.equal(verifiedMount?.valid, true);
    assert.equal(verifiedMount?.byteSha256, byteSha256);
    assert.equal(verifiedMount?.stateRoot, image.stateRoot);

    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: {
          imageIds: ['icalendar-rrule-dst'],
          query: 'WKST',
          limit: 3,
        },
      },
    });
    const mcpSearch = await waitForId(3);
    assert.ok(!mcpSearch.error && !mcpSearch.result?.isError);
    const searchPayload = JSON.parse(
      (mcpSearch.result?.content ?? []).map((item) => item.text ?? '').join('')
    );
    mcpReceiptId = searchPayload.receipts?.[0]?.receiptId;
    assert.match(mcpReceiptId, /^qr_[a-f0-9]{24}$/);
    assert.ok(searchPayload.hits.length >= 1);
  } finally {
    child.stdin.end();
    child.kill();
    if (!childExited && child.exitCode === null && child.signalCode === null) {
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          child.kill('SIGKILL');
          resolve();
        }, 5000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  const auditFiles = readdirSync(auditDir);
  assert.ok(auditFiles.includes(`${mcpReceiptId}.json`));
  const mcpBundlePath = path.join(tmp, 'mcp.receipt.json');
  const exportedMcp = runCli([
    'receipt',
    'export',
    mcpReceiptId,
    '--audit-dir',
    auditDir,
    '--policy',
    policyPath,
    '--redact',
    '--out',
    mcpBundlePath,
  ]);
  assert.equal(exportedMcp.status, 0, exportedMcp.stderr);
  const verifiedMcp = runCli([
    'receipt',
    'verify',
    mcpBundlePath,
    '--pack',
    imagePath,
  ]);
  assert.equal(verifiedMcp.status, 0, verifiedMcp.stderr);
  assert.equal(JSON.parse(verifiedMcp.stdout).ok, true);

  // 5a. Negative tamper test: altering the query plan search term in the receipt fails verify.
  const tamperedReceiptPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(receiptPath, 'utf8'));
  tamperedBundle.receipt.queryResult.plan.search = 'nonexistentterm';
  writeFileSync(
    tamperedReceiptPath,
    `${JSON.stringify(tamperedBundle, null, 2)}\n`
  );
  const tamperedReceipt = runCli([
    'receipt',
    'verify',
    tamperedReceiptPath,
    '--pack',
    imagePath,
  ]);
  assert.equal(tamperedReceipt.error, undefined);
  assert.equal(tamperedReceipt.signal, null);
  assert.notEqual(
    tamperedReceipt.status,
    0,
    'tampered receipt bundle must fail verify'
  );
  assert.match(tamperedReceipt.stderr, /root mismatch/i);

  // 5b. Negative tamper test: flipping 1 byte in skills.v5 fails verify and receipt verify.
  const tamperedImagePath = path.join(tmp, 'tampered.v5');
  const mutatedBytes = Buffer.from(bytes);
  mutatedBytes[mutatedBytes.length - 1] ^= 0xff;
  writeFileSync(tamperedImagePath, mutatedBytes);
  const tamperedImageVerify = runCli(['verify', tamperedImagePath]);
  assert.equal(tamperedImageVerify.error, undefined);
  assert.equal(tamperedImageVerify.signal, null);
  assert.notEqual(
    tamperedImageVerify.status,
    0,
    '1-byte mutated image must fail knolo verify'
  );
  assert.match(tamperedImageVerify.stderr, /digest mismatch/i);
  const tamperedReceiptAgainstImage = runCli([
    'receipt',
    'verify',
    receiptPath,
    '--pack',
    tamperedImagePath,
  ]);
  assert.equal(tamperedReceiptAgainstImage.error, undefined);
  assert.equal(tamperedReceiptAgainstImage.signal, null);
  assert.notEqual(
    tamperedReceiptAgainstImage.status,
    0,
    'receipt verify against 1-byte mutated image must fail'
  );
  assert.match(tamperedReceiptAgainstImage.stderr, /digest mismatch/i);

  console.log(
    JSON.stringify(
      {
        ok: true,
        byteSha256,
        stateRoot: image.stateRoot,
        chunks: publishReport.chunks,
        bytes: publishReport.bytes,
        publishFindings: publishReport.findings.length,
        committedReceiptVerified: verifyReport.ok,
        bundleSha256: citeReport.bundleSha256,
        mcpReceiptVerified: true,
        tamperedReceiptRejected: tamperedReceipt.status !== 0,
        tamperedImageRejected:
          tamperedImageVerify.status !== 0 &&
          tamperedReceiptAgainstImage.status !== 0,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
