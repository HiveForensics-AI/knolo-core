// Check the committed Bounty Triage pack, then exercise the real local MCP
// server and the receipt export/verify/cite/tamper flow.
// Usage: node examples/bounty-triage/verify.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const verifyDir = path.join(here, 'verification');
const imagePath = path.join(verifyDir, 'skills.v5');
const policyPath = path.join(verifyDir, 'policy.json');
const pinsPath = path.join(verifyDir, 'pins.json');

function runCli(args, cwd) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

function parseToolResult(result) {
  const text = result.content?.find((part) => part.type === 'text')?.text ?? '';
  const payload = result.structuredContent ?? JSON.parse(text);
  assert.equal(typeof payload, 'object');
  return payload;
}

function readJson(p) {
  return JSON.parse(readFileSync(p, 'utf8'));
}

// ---------------------------------------------------------------- pin checks
const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const pins = readJson(pinsPath);
const readme = readFileSync(path.join(here, 'README.md'), 'utf8');
const stateRoot = pins.scopes.skills.stateRoot;

assert.equal(byteSha256, pins.scopes.skills.sha256, 'skills.v5 sha256 pin');
assert.match(stateRoot, /^sha256-[a-f0-9]{64}$/, 'stateRoot format');
assert.ok(
  readme.includes(byteSha256),
  'README documents the current image sha256'
);
assert.ok(readme.includes(stateRoot), 'README documents the current stateRoot');
assert.ok(
  existsSync(cliBin),
  'build @knolo/cli before running this verification'
);
assert.ok(
  existsSync(mcpBin),
  'build @knolo/mcp before running this verification'
);

// ------------------------------------------------- committed receipt checks
const receiptNames = readdirSync(verifyDir)
  .filter((f) => f.endsWith('.receipt.json'))
  .map((f) => f.slice(0, -'.receipt.json'.length))
  .sort();
assert.ok(
  receiptNames.length >= 3,
  'at least three sample receipts are committed'
);

for (const name of receiptNames) {
  const bundlePath = path.join(verifyDir, `${name}.receipt.json`);
  const bundle = readJson(bundlePath);
  assert.equal(
    bundle.version,
    'knolo-receipt-bundle-v1',
    `${name}: bundle version`
  );
  assert.equal(bundle.pack.byteSha256, byteSha256, `${name}: bundle byte pin`);
  assert.equal(
    bundle.pack.stateRoot,
    stateRoot,
    `${name}: bundle stateRoot pin`
  );

  const verified = runCli(
    ['receipt', 'verify', bundlePath, '--pack', imagePath],
    repo
  );
  assert.equal(
    verified.status,
    0,
    `${name}: verify exited ${verified.status}\n${verified.stderr}`
  );
  const verifyReport = JSON.parse(verified.stdout);
  assert.equal(verifyReport.ok, true, `${name}: verify ok`);
  assert.equal(verifyReport.decision, 'allow', `${name}: verify decision`);
  assert.equal(
    verifyReport.integrity,
    'record-and-replay',
    `${name}: verify integrity`
  );
  assert.equal(
    verifyReport.byteSha256,
    byteSha256,
    `${name}: verified byte pin`
  );
  assert.equal(
    verifyReport.stateRoot,
    stateRoot,
    `${name}: verified stateRoot pin`
  );
  assert.deepEqual(
    verifyReport,
    readJson(path.join(verifyDir, `${name}.verify.json`)),
    `${name}: committed verify report is current`
  );

  const cited = runCli(
    ['receipt', 'cite', bundlePath, '--pack', imagePath],
    repo
  );
  assert.equal(
    cited.status,
    0,
    `${name}: cite exited ${cited.status}\n${cited.stderr}`
  );
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(
    citeReport.version,
    'knolo-verified-answer-v1',
    `${name}: cite version`
  );
  assert.equal(
    citeReport.pack.byteSha256,
    byteSha256,
    `${name}: cite byte pin`
  );
  assert.equal(
    citeReport.pack.stateRoot,
    stateRoot,
    `${name}: cite stateRoot pin`
  );
  assert.deepEqual(
    citeReport,
    readJson(path.join(verifyDir, `${name}.cite.json`)),
    `${name}: committed cite report is current`
  );
}

// ---------------------------------------------------- live MCP + receipt run
const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-bounty-triage-verify-'));
const auditDir = path.join(tmp, 'audit');
const configPath = path.join(tmp, 'knolo-mcp.json');
const config = {
  agentId: 'bounty-triage-verify',
  auditDir,
  mounts: [
    {
      id: 'triage',
      path: imagePath,
      sha256: byteSha256,
      stateRoot,
      policyPath,
      agents: ['bounty-triage-verify'],
      principal: 'box:reader',
    },
  ],
};
mkdirSync(auditDir, { recursive: true });
writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
  cwd: repo,
  stdio: ['pipe', 'pipe', 'pipe'],
});
const pending = new Map();
let nextId = 1;
let stderr = '';
child.stderr.setEncoding('utf8');
child.stderr.on('data', (chunk) => {
  stderr += chunk;
});
const rl = readline.createInterface({
  input: child.stdout,
  crlfDelay: Infinity,
});
rl.on('line', (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  clearTimeout(entry.timer);
  if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
  else entry.resolve(message.result);
});

function request(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out waiting for MCP ${method}\n${stderr}`));
    }, 15000);
    pending.set(id, { resolve, reject, timer });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
    );
  });
}

function notify(method, params = {}) {
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
}

const query =
  'board has thousands of open pull requests and zero merged pull requests should an agent work on it';

try {
  await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'bounty-triage-pack', version: '1.0.0' },
  });
  notify('notifications/initialized');
  const listed = await request('tools/list');
  const names = (listed.tools ?? []).map((tool) => tool.name).sort();
  for (const name of [
    'knolo_get',
    'knolo_search',
    'knolo_status',
    'knolo_verify',
  ]) {
    assert.ok(names.includes(name), `MCP server exposes ${name}`);
  }

  const searchResult = await request('tools/call', {
    name: 'knolo_search',
    arguments: { query, limit: 5 },
  });
  assert.ok(!searchResult.isError, JSON.stringify(searchResult));
  const search = parseToolResult(searchResult);
  assert.ok(
    Array.isArray(search.hits) && search.hits.length > 0,
    'MCP search returns a hit'
  );

  let receiptId = search.receipts?.[0]?.receiptId ?? search.hits[0]?.receiptId;
  const auditFiles = readdirSync(auditDir).filter((f) => f.endsWith('.json'));
  if (!receiptId) {
    assert.ok(auditFiles.length > 0, 'MCP search wrote an audit receipt');
    receiptId = auditFiles[auditFiles.length - 1].replace(/\.json$/, '');
  }
  assert.match(receiptId, /^qr_/, 'MCP search returns a real receipt id');

  const rawReceipt = readJson(path.join(auditDir, `${receiptId}.json`));
  assert.equal(rawReceipt.version, 'openclaw-knolo-query-v1');
  assert.equal(
    rawReceipt.byteSha256,
    byteSha256,
    'live receipt uses pinned bytes'
  );
  assert.equal(
    rawReceipt.stateRoot,
    stateRoot,
    'live receipt uses pinned stateRoot'
  );

  // Export the live receipt (redacted) from stdout; per-run files stay in tmp.
  const exported = runCli(
    ['receipt', 'export', receiptId, '--config', configPath, '--redact'],
    repo
  );
  assert.equal(exported.status, 0, exported.stderr || exported.stdout);
  const bundleOut = path.join(tmp, 'search.receipt.json');
  writeFileSync(bundleOut, exported.stdout);

  const verified = runCli(
    ['receipt', 'verify', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(verified.status, 0, verified.stderr);
  const verifyReport = JSON.parse(verified.stdout);
  assert.equal(verifyReport.ok, true);
  assert.equal(verifyReport.integrity, 'record-and-replay');
  assert.equal(verifyReport.redactedCaller, true);
  assert.equal(
    verifyReport.byteSha256,
    byteSha256,
    'verified live bundle uses pinned bytes'
  );
  assert.equal(
    verifyReport.stateRoot,
    stateRoot,
    'verified live bundle uses pinned stateRoot'
  );

  const cited = runCli(
    ['receipt', 'cite', bundleOut, '--pack', imagePath],
    repo
  );
  assert.equal(cited.status, 0, cited.stderr);
  const citeReport = JSON.parse(cited.stdout);
  assert.equal(citeReport.version, 'knolo-verified-answer-v1');
  assert.equal(citeReport.pack.byteSha256, byteSha256);
  assert.equal(citeReport.pack.stateRoot, stateRoot);

  // Tampered bundle: pack digest flipped, verify must fail closed.
  const tamperedPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedBundle.pack.byteSha256 = '0'.repeat(64);
  assert.notEqual(tamperedBundle.pack.byteSha256, byteSha256);
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tampered = runCli(
    ['receipt', 'verify', tamperedPath, '--pack', imagePath],
    repo
  );
  assert.notEqual(tampered.status, 0, 'tampered bundle must fail verify');
  assert.match(
    tampered.stderr,
    /receipt bundle pack byte digest mismatch/i,
    'tampered pack digest must fail the integrity check'
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        query,
        mcpTools: names,
        hitCount: search.hits.length,
        liveReceiptId: receiptId,
        byteSha256,
        stateRoot,
        committedReceipts: receiptNames,
        verifyOk: verifyReport.ok,
        tamperedRejected: tampered.status !== 0,
        tamperFailure: tampered.stderr.trim(),
        generatedArtifacts: 'temporary directory only',
      },
      null,
      2
    )
  );
} finally {
  for (const entry of pending.values()) clearTimeout(entry.timer);
  rl.close();
  child.kill();
  rmSync(tmp, { recursive: true, force: true });
}
