// Offline MCP smoke test for the built synthetic pack.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const tools = process.env.KNOLO_TOOLS;
assert.ok(tools && path.isAbsolute(tools), 'Set absolute KNOLO_TOOLS');
const modules = path.join(tools, 'node_modules', '@knolo');
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'verification');
const pins = JSON.parse(readFileSync(path.join(dir, 'pins.json'), 'utf8'));
const temp = mkdtempSync(path.join(tmpdir(), 'knolo-sales-mcp-'));
const config = path.join(temp, 'mcp.json');
const audit = path.join(temp, 'audit');
writeFileSync(config, JSON.stringify({
  agentId: 'publisher', grokHome: path.join(temp, 'grok'), auditDir: audit,
  mounts: [{ id: 'skills', path: path.join(dir, 'skills.v5'),
    sha256: pins.scopes.skills.sha256, stateRoot: pins.scopes.skills.stateRoot,
    policyPath: path.join(dir, 'policy.json'), agents: ['publisher'], principal: 'box:reader' }]
}), { flag: 'wx' });
const server = spawn(process.execPath, [path.join(modules, 'mcp', 'bin', 'knolo-mcp.mjs'),
  '--config', config], { stdio: ['pipe', 'pipe', 'pipe'] });
const lines = createInterface({ input: server.stdout });
const pending = new Map();
lines.on('line', line => {
  const msg = JSON.parse(line);
  const waiter = pending.get(msg.id);
  if (waiter) { pending.delete(msg.id); clearTimeout(waiter.timer); waiter.resolve(msg); }
});
function send(message) {
  server.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
}
function request(id, method, params) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('MCP timeout')); }, 15000);
    pending.set(id, { resolve, timer });
    send({ id, method, params });
  });
}
try {
  const init = await request(1, 'initialize', { protocolVersion: '2025-11-25',
    capabilities: {}, clientInfo: { name: 'sales-pack-smoke', version: '1' } });
  assert.equal(init.result.serverInfo.name, 'knolo');
  send({ method: 'notifications/initialized' });
  const list = await request(2, 'tools/list', {});
  assert.ok(list.result.tools.some(t => t.name === 'knolo_search' && t.annotations.readOnlyHint));
  const result = await request(3, 'tools/call', {
    name: 'knolo_search', arguments: { query: 'currency', limit: 5 }
  });
  const content = result.result.structuredContent;
  assert.ok(content.hits.length > 0);
  assert.equal(content.hits[0].stateRoot, pins.scopes.skills.stateRoot);
  const id = content.receipts[0].receiptId;
  const bundle = path.join(process.argv.includes('--save-evidence') ? dir : temp, 'search.receipt.json');
  function cli(args) {
    const r = spawnSync(process.execPath, [path.join(modules, 'cli', 'bin', 'knolo.mjs'), ...args],
      { encoding: 'utf8', timeout: 15000 });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  }
  cli(['receipt', 'export', id, '--audit-dir', audit, '--policy', path.join(dir, 'policy.json'),
    '--redact', '--out', bundle]);
  const verified = cli(['receipt', 'verify', bundle, '--pack', path.join(dir, 'skills.v5')]);
  const cited = cli(['receipt', 'cite', bundle, '--pack', path.join(dir, 'skills.v5')]);
  assert.equal(verified.ok, true);
  assert.equal(cited.pack.stateRoot, pins.scopes.skills.stateRoot);
  if (process.argv.includes('--save-evidence')) {
    writeFileSync(path.join(dir, 'receipt-verify.json'), JSON.stringify(verified, null, 2) + '\n', { flag: 'wx' });
    writeFileSync(path.join(dir, 'receipt-cite.json'), JSON.stringify(cited, null, 2) + '\n', { flag: 'wx' });
  }
  console.log('MCP search and receipt verification passed');
} finally {
  lines.close();
  server.kill();
  for (const waiter of pending.values()) clearTimeout(waiter.timer);
}
