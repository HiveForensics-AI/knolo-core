// Run a real local knolo_search, export its receipt with caller redaction,
// verify it offline, and reject an attempt to hide the query text.
// Usage: node examples/search-share-redacted/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const imagePath = path.join(repo, 'examples/glama/demo.v5');
const policyPath = path.join(repo, 'examples/glama/policy.json');
const pinsPath = path.join(repo, 'examples/glama/pins.json');
const mcpBin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const query = 'annual enterprise refunds';
const tmp = await mkdtemp(path.join(os.tmpdir(), 'knolo-search-share-'));

function runCli(args) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd: repo,
    encoding: 'utf8',
  });
}

function parseToolResult(result) {
  const text = result.content?.find((part) => part.type === 'text')?.text ?? '';
  return result.structuredContent ?? JSON.parse(text);
}

const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
const imageBytes = await readFile(imagePath);
const byteSha256 = createHash('sha256').update(imageBytes).digest('hex');
assert.equal(byteSha256, pins.sha256, 'fixture image sha256 matches its pin');
assert.match(pins.stateRoot, /^sha256-[a-f0-9]{64}$/);

const auditDir = path.join(tmp, 'audit');
const configPath = path.join(tmp, 'knolo-mcp.json');
const config = {
  agentId: 'receipt-walkthrough',
  auditDir,
  mounts: [
    {
      id: 'glama-demo',
      path: imagePath,
      sha256: byteSha256,
      stateRoot: pins.stateRoot,
      policyPath,
      agents: ['receipt-walkthrough'],
      principal: 'mcp:reader',
    },
  ],
};
await mkdir(auditDir, { recursive: true });
await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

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
  crlfDelay: Infinite,
});
rl.on('line', (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return;
  }
  if (message.id === undefined) return;
  const entry = pending.get(message.id);
  if (!entry) return;
  pending.delete(message.id);
  clearTimeout(entry.timer);
  if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
  else entry.resolve(message.result);
});
child.on('exit', (code, signal) => {
  for (const [id, entry] of pending) {
    clearTimeout(entry.timer);
    entry.reject(
      new Error(
        `MCP exited (${code ?? signal}) before response ${id}: ${stderr}`
      )
    );
  }
  pending.clear();
});

function request(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Timed out waiting for MCP ${method}: ${stderr}`));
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

try {
  const initialized = await request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'search-share-redacted-example', version: '1.0.0' },
  });
  assert.equal(initialized.serverInfo?.name, 'knolo');
  notify('notifications/initialized');

  const listed = await request('tools/list');
  assert.ok((listed.tools ?? []).some((tool) => tool.name === 'knolo_search'));
  const result = await request('tools/call', {
    name: 'knolo_search',
    arguments: { imageId: 'glama-demo', query, limit: 3 },
  });
  assert.ok(!result.isError, JSON.stringify(result));
  const search = parseToolResult(result);
  assert.ok(search.hits?.length > 0, 'local knolo_search returns evidence');
  const receiptId =
    search.receipts?.[0]?.receiptId ?? search.hits[0]?.receiptId;
  assert.match(receiptId ?? '', /^qr_[a-f0-9]{24}$/);
  const rawReceipt = JSON.parse(
    await readFile(path.join(auditDir, `${receiptId}.json`), 'utf8')
  );
  assert.equal(
    rawReceipt.query,
    query,
    'the generated receipt records the query'
  );

  const bundlePath = path.join(tmp, 'redacted.receipt.json');
  const exported = runCli([
    'receipt',
    'export',
    receiptId,
    '--config',
    configPath,
    '--redact',
    '--out',
    bundlePath,
  ]);
  assert.equal(exported.status, 0, exported.stderr || exported.stdout);
  const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
  assert.equal(bundle.redacted?.caller, true);
  assert.equal(bundle.receipt.caller, undefined, 'caller is omitted');
  assert.equal(bundle.receipt.recordDigest, undefined);
  assert.equal(bundle.receipt.query, query, 'redaction retains the query text');

  const verified = runCli([
    'receipt',
    'verify',
    bundlePath,
    '--pack',
    imagePath,
  ]);
  assert.equal(verified.status, 0, verified.stderr || verified.stdout);
  const report = JSON.parse(verified.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.redactedCaller, true);

  // The plan remains bound to searched terms even in a caller-redacted bundle.
  // Removing the question must not create a shareable, apparently valid proof.
  const hiddenQueryPath = path.join(tmp, 'hidden-query.receipt.json');
  await writeFile(
    hiddenQueryPath,
    `${JSON.stringify({ ...bundle, receipt: { ...bundle.receipt, query: '' } }, null, 2)}\n`
  );
  const hidden = runCli([
    'receipt',
    'verify',
    hiddenQueryPath,
    '--pack',
    imagePath,
  ]);
  assert.notEqual(hidden.status, 0, 'hiding the query fails closed');
  assert.match(hidden.stderr, /missing the query text/i);

  console.log(
    JSON.stringify(
      {
        ok: true,
        query,
        receiptId,
        stateRoot: pins.stateRoot,
        callerRedacted: true,
        queryRetained: true,
        redactedBundleVerified: true,
        hiddenQueryRejected: true,
        artifacts: 'temporary directory only',
      },
      null,
      2
    )
  );
} finally {
  for (const entry of pending.values()) clearTimeout(entry.timer);
  rl.close();
  child.stdin.end();
  child.kill();
  await rm(tmp, { recursive: true, force: true });
}
