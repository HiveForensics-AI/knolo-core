import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const temp = await mkdtemp(path.join(tmpdir(), 'knolo-zone-'));
const run = (script, args) => execFileSync(process.execPath, [path.join(root, script), ...args],
  {encoding: 'utf8', cwd: root, maxBuffer: 8 * 1024 * 1024});
let server;
let lines;
try {
  run('examples/time-zone-scheduling-pack/check-timezones.mjs', []);
  const config = path.join(temp, 'box.json');
  const out = path.join(temp, 'box');
  await writeFile(config, JSON.stringify({
    output: out, grokHome: path.join(temp, 'empty-home'),
    agents: ['box'], scopes: {
      files: {roots: [path.join(here, 'knowledge')]},
      skills: {roots: []}, memory: {roots: []}, transcripts: {roots: []},
    },
  }));
  run('packages/box/bin/knolo-box.mjs', ['build', '--config', config]);
  const mcpConfig = path.join(out, 'knolo-mcp-shared.json');
  const image = path.join(out, 'files.v5');
  const cfg = JSON.parse(await readFile(mcpConfig, 'utf8'));
  server = spawn(process.execPath, [path.join(root, 'packages/mcp/bin/knolo-mcp.mjs'),
    '--config', mcpConfig], {stdio: ['pipe', 'pipe', 'pipe']});
  let stderr = '';
  server.stderr.on('data', chunk => { stderr += chunk; });
  lines = readline.createInterface({input: server.stdout});
  const pending = new Map();
  let id = 0;
  lines.on('line', line => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    const callback = pending.get(message.id);
    if (callback) { pending.delete(message.id); callback(message); }
  });
  function request(method, params = {}) {
    const requestId = ++id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error('MCP timeout: ' + method + ' ' + stderr));
      }, 15000);
      pending.set(requestId, message => {
        clearTimeout(timer);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      });
      server.stdin.write(JSON.stringify({jsonrpc: '2.0', id: requestId, method, params}) + '\n');
    });
  }
  await request('initialize', {protocolVersion: '2025-03-26', capabilities: {},
    clientInfo: {name: 'zone-pack-example', version: '1.0.0'}});
  server.stdin.write(JSON.stringify({jsonrpc: '2.0', method: 'notifications/initialized'}) + '\n');
  const response = await request('tools/call', {name: 'knolo_search',
    arguments: {query: 'ambiguous local time', limit: 4}});
  assert.ok(!response.isError, JSON.stringify(response));
  const data = response.structuredContent ?? JSON.parse(response.content.find(c => c.type === 'text').text);
  const receiptId = data.hits?.[0]?.receiptId;
  assert.match(receiptId ?? '', /^qr_[a-f0-9]{24}$/);
  const bundle = path.join(temp, 'receipt.json');
  const exported = run('packages/cli/bin/knolo.mjs', ['receipt', 'export', receiptId,
    '--config', mcpConfig, '--redact']);
  await writeFile(bundle, exported);
  const verify = JSON.parse(run('packages/cli/bin/knolo.mjs',
    ['receipt', 'verify', bundle, '--pack', image]));
  const cite = JSON.parse(run('packages/cli/bin/knolo.mjs',
    ['receipt', 'cite', bundle, '--pack', image]));
  const pins = JSON.parse(await readFile(path.join(out, 'pins.json'), 'utf8'));
  const artifacts = path.join(here, 'artifacts');
  await mkdir(artifacts, {recursive: true});
  await copyFile(image, path.join(artifacts, 'files.v5'));
  await copyFile(bundle, path.join(artifacts, 'receipt.json'));
  await writeFile(path.join(artifacts, 'pins.json'), JSON.stringify(pins, null, 2) + '\n');
  await writeFile(path.join(artifacts, 'verify.json'), JSON.stringify(verify, null, 2) + '\n');
  await writeFile(path.join(artifacts, 'cite.json'), JSON.stringify(cite, null, 2) + '\n');
  assert.ok(cfg.mounts.length);
  console.log(JSON.stringify({receiptId, verify, cite, pins}, null, 2));
} finally {
  lines?.close();
  server?.kill();
  await rm(temp, {recursive: true, force: true});
}
