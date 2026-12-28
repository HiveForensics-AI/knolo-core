// Run an MCP search, export a caller-redacted portable receipt, and prove that
// hiding the query text invalidates the bundle. No network access is required.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const glamaDir = path.join(repoRoot, 'examples/glama');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const pins = JSON.parse(await readFile(path.join(glamaDir, 'pins.json'), 'utf8'));
const work = await mkdtemp(path.join(os.tmpdir(), 'knolo-search-to-share-'));
const auditDir = path.join(work, 'audit');
const imagePath = path.join(glamaDir, 'demo.v5');
const bundlePath = path.join(work, 'shareable.receipt.json');
const alteredPath = path.join(work, 'query-hidden.receipt.json');
const configPath = path.join(work, 'knolo-mcp.json');
let server;

function requireSuccess(result, label) {
  if (result.status !== 0) {
    throw new Error(`${label} failed:\n${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

function startMcp() {
  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const pending = new Map();
  let nextId = 1;
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const lines = createInterface({ input: child.stdout });
  lines.on('line', (line) => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message.id === undefined || !pending.has(message.id)) return;
    const item = pending.get(message.id);
    pending.delete(message.id);
    clearTimeout(item.timer);
    if (message.error) item.reject(new Error(message.error.message || JSON.stringify(message.error)));
    else item.resolve(message.result);
  });
  child.on('exit', (code) => {
    for (const item of pending.values()) {
      clearTimeout(item.timer);
      item.reject(new Error(`MCP server exited (${code}): ${stderr}`));
    }
    pending.clear();
  });
  return {
    child,
    notify(method, params = {}) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
    },
    request(method, params = {}) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`Timed out waiting for ${method}: ${stderr}`));
        }, 10000);
        pending.set(id, { resolve, reject, timer });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    },
  };
}

try {
  await writeFile(configPath, `${JSON.stringify({
    agentId: 'search-to-share-demo',
    auditDir,
    mounts: [{
      id: 'glama-demo',
      path: imagePath,
      sha256: pins.sha256,
      stateRoot: pins.stateRoot,
      policyPath: path.join(glamaDir, 'policy.json'),
      agents: ['search-to-share-demo'],
      principal: 'mcp:reader',
    }],
  }, null, 2)}\n`);

  server = startMcp();
  await server.request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'knolo-search-to-share', version: '1.0.0' },
  });
  server.notify('notifications/initialized');
  const tools = await server.request('tools/list');
  assert.ok(tools.tools.some((tool) => tool.name === 'knolo_search'));

  const searched = await server.request('tools/call', {
    name: 'knolo_search',
    arguments: { query: 'enterprise refunds', imageIds: ['glama-demo'], limit: 3 },
  });
  assert.notEqual(searched.isError, true, JSON.stringify(searched));
  const receiptId = searched.structuredContent?.receipts?.[0]?.receiptId;
  assert.match(receiptId ?? '', /^qr_[a-f0-9]{24}$/);

  requireSuccess(spawnSync(process.execPath, [
    cliBin, 'receipt', 'export', receiptId, '--config', configPath,
    '--redact', '--out', bundlePath,
  ], { cwd: repoRoot, encoding: 'utf8' }), 'knolo receipt export');

  const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
  assert.equal(bundle.version, 'knolo-receipt-bundle-v1');
  assert.equal(bundle.redacted?.caller, true);
  assert.equal(bundle.receipt?.caller, undefined);
  assert.match(bundle.receipt?.query ?? '', /enterprise refunds/);
  const verified = requireSuccess(spawnSync(process.execPath, [
    cliBin, 'receipt', 'verify', bundlePath, '--pack', imagePath,
  ], { cwd: repoRoot, encoding: 'utf8' }), 'knolo receipt verify');
  assert.match(verified, /"ok": true/);

  // Redaction intentionally covers caller metadata, not the query proof.
  // Removing the query must make verification fail closed.
  const hiddenQuery = structuredClone(bundle);
  delete hiddenQuery.receipt.query;
  await writeFile(alteredPath, `${JSON.stringify(hiddenQuery, null, 2)}\n`);
  const rejected = spawnSync(process.execPath, [
    cliBin, 'receipt', 'verify', alteredPath, '--pack', imagePath,
  ], { cwd: repoRoot, encoding: 'utf8' });
  assert.notEqual(rejected.status, 0, 'a bundle with a hidden query must fail verification');

  console.log(JSON.stringify({
    ok: true,
    receiptId,
    bundle: 'shareable.receipt.json',
    redactedCaller: true,
    queryRetained: bundle.receipt.query,
    verified: true,
    hiddenQueryRejected: true,
  }, null, 2));
} finally {
  server?.child.kill('SIGTERM');
  await rm(work, { recursive: true, force: true });
}
