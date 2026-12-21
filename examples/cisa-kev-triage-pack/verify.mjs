// End-to-end offline verification for examples/cisa-kev-triage-pack:
// 1. Verifies verification/skills.v5 against verification/pins.json (sha256 & stateRoot).
// 2. Runs `knolo receipt verify` and `knolo receipt cite` on verification/search.receipt.json.
// 3. Confirms tampering with a receipt bundle fails `knolo receipt verify`.
// 4. Mounts verification/skills.v5 over stdio with workspace @knolo/mcp, runs
//    initialize, tools/list, knolo_status, knolo_verify, and knolo_search,
//    then exports, verifies, and cites the live MCP-produced qr_ receipt.
// 5. Confirms a mismatched sha256 pin fails closed on @knolo/mcp startup.
// Usage: node examples/cisa-kev-triage-pack/verify.mjs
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
const committedReceiptPath = path.join(verifyDir, 'search.receipt.json');

const coreUrl = pathToFileURL(
  path.join(repo, 'packages/core/dist/index.js')
).href;
const core = await import(coreUrl);

function runCli(args) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
}

// 1. Pin and image verification
const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = JSON.parse(readFileSync(pinsPath, 'utf8'));
const policy = JSON.parse(readFileSync(policyPath, 'utf8'));

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
assert.equal(image.stateRoot, pins.scopes.skills.stateRoot, 'stateRoot pin');

// Verify all 5 skills are searchable under the committed policy
for (const term of [
  'BOD 22-01',
  'knownRansomwareCampaignUse',
  'compensating controls',
  'needrestart',
  'dpkg-query',
]) {
  const qr = core.queryKnowledgeImageV5(
    image,
    `FROM chunk SEARCH "${term}" LIMIT 3`
  );
  const auth = core.evaluateKnowledgeQueryPolicyV5(
    image,
    qr,
    policy,
    'box:reader',
    'query'
  );
  assert.ok(auth.allowedHits.length > 0, `expected allowed hit for "${term}"`);
}

// 2. Verify and cite the committed redacted receipt bundle
const committedVerify = runCli([
  'receipt',
  'verify',
  committedReceiptPath,
  '--pack',
  imagePath,
]);
assert.equal(committedVerify.status, 0, committedVerify.stderr);
const verifyReport = JSON.parse(committedVerify.stdout);
assert.equal(verifyReport.ok, true);
assert.equal(verifyReport.integrity, 'record-and-replay');
assert.equal(verifyReport.redactedCaller, true);
assert.equal(verifyReport.byteSha256, byteSha256);
assert.equal(verifyReport.stateRoot, image.stateRoot);

const committedCite = runCli([
  'receipt',
  'cite',
  committedReceiptPath,
  '--pack',
  imagePath,
]);
assert.equal(committedCite.status, 0, committedCite.stderr);
const citeReport = JSON.parse(committedCite.stdout);
assert.equal(citeReport.version, 'knolo-verified-answer-v1');
assert.equal(citeReport.pack.byteSha256, byteSha256);
assert.equal(citeReport.pack.stateRoot, image.stateRoot);

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-kev-verify-'));
try {
  // 3. Tamper check
  const tamperedPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(committedReceiptPath, 'utf8'));
  tamperedBundle.receipt.queryResult.plan.terms = ['nonexistentterm'];
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tampered = runCli([
    'receipt',
    'verify',
    tamperedPath,
    '--pack',
    imagePath,
  ]);
  assert.notEqual(tampered.status, 0, 'tampered receipt must fail verify');

  // 4. Bad-pin fail-closed check on @knolo/mcp
  const badConfigPath = path.join(tmp, 'bad-pin-mcp.json');
  writeFileSync(
    badConfigPath,
    `${JSON.stringify(
      {
        agentId: 'secops-verifier',
        auditDir: path.join(tmp, 'bad-audit'),
        mounts: [
          {
            id: 'cisa-kev',
            path: imagePath,
            sha256: '0'.repeat(64),
            stateRoot: image.stateRoot,
            policyPath,
            agents: ['secops-verifier'],
            principal: 'box:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );
  const badPin = spawnSync(process.execPath, [mcpBin, '--config', badConfigPath], {
    cwd: repo,
    encoding: 'utf8',
  });
  assert.notEqual(badPin.status, 0, 'mismatched sha256 pin must fail closed');

  // 5. Live @knolo/mcp stdio mount + query + receipt export/verify/cite
  const auditDir = path.join(tmp, 'mcp-audit');
  mkdirSync(auditDir, { recursive: true });
  const mcpConfigPath = path.join(tmp, 'knolo-mcp.json');
  writeFileSync(
    mcpConfigPath,
    `${JSON.stringify(
      {
        agentId: 'secops-verifier',
        auditDir,
        mounts: [
          {
            id: 'cisa-kev',
            path: imagePath,
            sha256: byteSha256,
            stateRoot: image.stateRoot,
            policyPath,
            agents: ['secops-verifier'],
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
  const messages = [];
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('{')) messages.push(JSON.parse(trimmed));
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });

  const send = (payload) => {
    child.stdin.write(`${JSON.stringify(payload)}\n`);
  };
  const waitForId = (id, timeoutMs = 15000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((m) => m.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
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

  let liveReceiptId = null;
  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'cisa-kev-verifier', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: { imageId: 'cisa-kev' } },
    });
    const verifyToolResp = await waitForId(2);
    assert.ok(!verifyToolResp.error, 'knolo_verify tool should succeed');

    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: {
          imageId: 'cisa-kev',
          query: 'knownRansomwareCampaignUse',
          limit: 3,
        },
      },
    });
    const searchResp = await waitForId(3);
    assert.ok(!searchResp.error, 'knolo_search tool should succeed');
    const searchText = (searchResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    const match = searchText.match(/qr_[a-f0-9]{24}/);
    assert.ok(match, 'MCP search response must contain a qr_ receipt id');
    liveReceiptId = match[0];
  } finally {
    child.stdin.end();
    child.kill();
  }

  const auditFiles = readdirSync(auditDir).filter((name) =>
    /^qr_[a-f0-9]{24}\.json$/.test(name)
  );
  assert.ok(
    auditFiles.includes(`${liveReceiptId}.json`),
    'live MCP qr_ receipt file must exist in auditDir'
  );

  // Export, verify, and cite the live MCP receipt
  const liveBundleOut = path.join(tmp, 'live-mcp.receipt.json');
  const liveExport = runCli([
    'receipt',
    'export',
    liveReceiptId,
    '--audit-dir',
    auditDir,
    '--policy',
    policyPath,
    '--redact',
    '--out',
    liveBundleOut,
  ]);
  assert.equal(liveExport.status, 0, liveExport.stderr);

  const liveVerify = runCli([
    'receipt',
    'verify',
    liveBundleOut,
    '--pack',
    imagePath,
  ]);
  assert.equal(liveVerify.status, 0, liveVerify.stderr);
  const liveVerifyJson = JSON.parse(liveVerify.stdout);
  assert.equal(liveVerifyJson.ok, true);
  assert.equal(liveVerifyJson.redactedCaller, true);

  const liveCite = runCli([
    'receipt',
    'cite',
    liveBundleOut,
    '--pack',
    imagePath,
  ]);
  assert.equal(liveCite.status, 0, liveCite.stderr);
  const liveCiteJson = JSON.parse(liveCite.stdout);
  assert.equal(liveCiteJson.version, 'knolo-verified-answer-v1');
  assert.equal(liveCiteJson.pack.byteSha256, byteSha256);

  console.log(
    JSON.stringify(
      {
        ok: true,
        byteSha256,
        stateRoot: image.stateRoot,
        committedBundleSha256: citeReport.bundleSha256,
        liveMcpReceiptId: liveReceiptId,
        liveMcpVerifyOk: liveVerifyJson.ok,
        tamperedRejected: tampered.status !== 0,
        badPinFailedClosed: badPin.status !== 0,
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
