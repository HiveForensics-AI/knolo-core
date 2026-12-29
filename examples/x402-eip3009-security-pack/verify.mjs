// Mount verification/skills.v5 locally (including over @knolo/mcp stdio when built),
// query it, export a redacted receipt bundle, verify it with `knolo receipt verify`,
// cite it with `knolo receipt cite`, and confirm a tampered copy fails verification.
// Pass --write-fixtures to persist verification/search.*.json artifacts.
// Usage: node examples/x402-eip3009-security-pack/verify.mjs [--write-fixtures]
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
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
const mcpDist = path.join(repo, 'packages/mcp/dist/index.js');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');
const writeFixtures = process.argv.includes('--write-fixtures');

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

const expression = 'FROM chunk SEARCH "receiveWithAuthorization" LIMIT 5';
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
  'expected receiveWithAuthorization hit'
);

const hit = authorization.allowedHits[0];
const receiptId = 'qr_3009a1b2c3d4e5f60718293a';
const receiptBody = {
  version: 'openclaw-knolo-query-v1',
  receiptId,
  createdAt: '2026-12-26T10:00:00.000Z',
  imageId: 'skills',
  byteSha256,
  stateRoot: image.stateRoot,
  caller: { agentId: 'auditor-demo', runId: 'x402-eip3009-check' },
  query: expression,
  match: 'all',
  hitCount: authorization.allowedHits.length,
  durationMs: 2,
  queryResult,
  authorization,
  returned: [{ objectId: hit.objectId, start: 0, end: 140 }],
};
const rawReceipt = {
  ...receiptBody,
  recordDigest: core.digestDomain(
    'openclaw-query-receipt',
    core.canonicalCbor(receiptBody)
  ),
};

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-x402-verify-'));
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
  const verifyJsonPath = path.join(tmp, 'search.verify.json');
  writeFileSync(verifyJsonPath, `${JSON.stringify(verifyReport, null, 2)}\n`);

  const cited = runCli(
    ['receipt', 'cite', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  assert.equal(citeReport.pack.byteSha256, byteSha256);
  assert.equal(citeReport.pack.stateRoot, image.stateRoot);
  const citeJsonPath = path.join(tmp, 'search.cite.json');
  writeFileSync(citeJsonPath, `${JSON.stringify(citeReport, null, 2)}\n`);

  // Tamper check: altering a replayed query plan term must fail verification.
  const tamperedPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedBundle.receipt.queryResult.plan.terms = ['nonexistentterm'];
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tampered = runCli(
    ['receipt', 'verify', tamperedPath, '--pack', imagePath],
    repo
  );
  assert.notEqual(tampered.status, 0, 'tampered bundle must fail verify');
  const tamperedJsonPath = path.join(tmp, 'search.verify-tampered.json');
  writeFileSync(
    tamperedJsonPath,
    `${JSON.stringify(
      {
        ok: false,
        exitCode: tampered.status,
        error: (tampered.stderr || '').trim(),
      },
      null,
      2
    )}\n`
  );

  if (writeFixtures) {
    copyFileSync(bundleOut, path.join(verifyDir, 'search.receipt.json'));
    copyFileSync(verifyJsonPath, path.join(verifyDir, 'search.verify.json'));
    copyFileSync(citeJsonPath, path.join(verifyDir, 'search.cite.json'));
    copyFileSync(
      tamperedJsonPath,
      path.join(verifyDir, 'search.verify-tampered.json')
    );
  }

  let mcpVerified = false;
  if (existsSync(mcpDist)) {
    const mcpAuditDir = path.join(tmp, 'mcp-audit');
    mkdirSync(mcpAuditDir, { recursive: true });
    const mcpConfigPath = path.join(tmp, 'knolo-mcp.json');
    writeFileSync(
      mcpConfigPath,
      `${JSON.stringify(
        {
          agentId: 'x402-auditor',
          auditDir: mcpAuditDir,
          mounts: [
            {
              id: 'x402-security-pack',
              path: imagePath,
              sha256: byteSha256,
              stateRoot: image.stateRoot,
              policyPath,
              agents: ['x402-auditor'],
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
    const messages = [];
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk;
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('{')) messages.push(JSON.parse(trimmed));
      }
    });
    const send = (payload) => child.stdin.write(`${JSON.stringify(payload)}\n`);
    const waitForId = (id, timeoutMs = 15000) =>
      new Promise((resolve, reject) => {
        const start = Date.now();
        const timer = setInterval(() => {
          const found = messages.find((msg) => msg.id === id);
          if (found) {
            clearInterval(timer);
            resolve(found);
            return;
          }
          if (Date.now() - start > timeoutMs) {
            clearInterval(timer);
            reject(new Error(`Timed out waiting for MCP id=${id}`));
          }
        }, 20);
      });

    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'x402-pack-verify', version: '0.0.0' },
        },
      });
      await waitForId(1);
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: {
            imageId: 'x402-security-pack',
            query: 'receiveWithAuthorization',
            limit: 3,
          },
        },
      });
      const searchResp = await waitForId(2);
      assert.ok(!searchResp.error, 'MCP knolo_search should succeed');
      const liveReceipts = readdirSync(mcpAuditDir).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.ok(liveReceipts.length >= 1, 'MCP search must emit a qr_ receipt');
      const liveReceiptId = liveReceipts[0].replace(/\.json$/, '');
      const liveBundle = path.join(tmp, 'mcp.receipt.json');
      assert.equal(
        runCli(
          [
            'receipt',
            'export',
            liveReceiptId,
            '--audit-dir',
            mcpAuditDir,
            '--policy',
            policyPath,
            '--redact',
            '--out',
            liveBundle,
          ],
          repo
        ).status,
        0
      );
      assert.equal(
        runCli(['receipt', 'verify', liveBundle, '--pack', imagePath], repo)
          .status,
        0
      );
      assert.equal(
        runCli(['receipt', 'cite', liveBundle, '--pack', imagePath], repo)
          .status,
        0
      );
      mcpVerified = true;
    } finally {
      child.stdin.end();
      child.kill();
    }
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
        verifyOk: verifyReport.ok,
        mcpVerified,
        tamperedRejected: tampered.status !== 0,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
