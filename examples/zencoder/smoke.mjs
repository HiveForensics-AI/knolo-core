// SPDX-License-Identifier: Apache-2.0
// Execute the Zencoder settings fragment's published stdio command, not an IDE.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareSettings } from './prepare-settings.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const demo = path.resolve(here, '../glama');
const json = async (file) => JSON.parse(await readFile(file, 'utf8'));
const pins = await json(path.join(demo, 'pins.json'));
const root = await mkdtemp(path.join(tmpdir(), 'knolo zencoder smoke '));
let child;
let exited;
try {
  const home = path.join(root, 'home');
  const auditDir = path.join(root, 'audit');
  await mkdir(home);
  await mkdir(auditDir);
  const keep = ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR'];
  const env = Object.fromEntries(keep.filter((key) => process.env[key]).map((key) => [key, process.env[key]]));
  const isolated = {
    ...env, HOME: home, USERPROFILE: home,
    XDG_CONFIG_HOME: path.join(home, 'config'), XDG_CACHE_HOME: path.join(home, 'cache'),
    npm_config_cache: process.env.npm_config_cache || path.join(root, 'npm-cache'),
    ...(process.env.npm_config_offline ? { npm_config_offline: process.env.npm_config_offline } : {}),
    npm_config_update_notifier: 'false', npm_config_audit: 'false', npm_config_fund: 'false',
  };
  const config = {
    agentId: 'zencoder-smoke', auditDir,
    mounts: [{
      id: 'glama-demo', path: path.join(demo, 'demo.v5'), sha256: pins.sha256,
      stateRoot: pins.stateRoot, policyPath: path.join(demo, 'policy.json'),
      agents: ['zencoder-smoke'], principal: 'mcp:reader',
    }],
  };
  const configPath = path.join(root, 'knolo config.json');
  await writeFile(configPath, JSON.stringify(config));
  const base = { 'editor.tabSize': 2, 'zencoder.mcpServers': { existing: { command: 'example-only' } } };
  const generated = await prepareSettings(configPath, base);
  assert.deepEqual(generated['zencoder.mcpServers'].existing, base['zencoder.mcpServers'].existing);
  assert.equal(generated['editor.tabSize'], 2);
  assert.ok(!Object.hasOwn(base['zencoder.mcpServers'], 'knolo'));
  await assert.rejects(() => prepareSettings(configPath, generated), /refusing to replace/);
  const launch = generated['zencoder.mcpServers'].knolo;
  const existingPath=path.join(root,'existing settings.json');
  const existingBytes=JSON.stringify(base);
  await writeFile(existingPath,existingBytes);
  const cli = spawnSync(process.execPath, [path.join(here, 'prepare-settings.mjs'), configPath,existingPath], { cwd: root, encoding: 'utf8', env: isolated, timeout: 30000 });
  assert.equal(cli.status, 0, cli.stderr);
  assert.deepEqual(JSON.parse(cli.stdout), generated);
  assert.equal(await readFile(existingPath,'utf8'),existingBytes,'Generator must not modify existing IDE settings');
  assert.deepEqual(launch.args, ['-y', '@knolo/mcp@0.2.6', '--config', configPath]);
  assert.equal(launch.command, 'npx');

  // Use the exact host startup argv for positive and negative invocations.
  function startupWith(file) {
    const result = spawnSync(launch.command, [...launch.args.slice(0, -1), file], {
      cwd: root, env: isolated, encoding: 'utf8', timeout: 90000,
    });
    assert.ifError(result.error);
    assert.equal(typeof result.status, 'number');
    assert.notEqual(result.status, 0, 'invalid config must fail closed');
    assert.equal(result.stdout.trim(), '', 'invalid startup must not emit MCP results');
    return result.stderr;
  }
  const wrongConfig = path.join(root, 'bad pin.json');
  const wrong = structuredClone(config);
  wrong.mounts[0].sha256 = '0'.repeat(64);
  await writeFile(wrongConfig, JSON.stringify(wrong));
  await assert.rejects(() => prepareSettings(wrongConfig), /does not match the supplied pin/);
  assert.match(startupWith(wrongConfig), /sha-?256|digest|pin|mismatch/i);
  assert.match(startupWith(path.join(root, 'missing config.json')), /config|ENOENT/i);

  const rebuildConfig = path.join(root, 'rebuild.json');
  await writeFile(rebuildConfig, JSON.stringify({ ...config, autoRebuild: { command: 'never-run' } }));
  await assert.rejects(() => prepareSettings(rebuildConfig), /does not launch autoRebuild/);

  child = spawn(launch.command, launch.args, { cwd: root, env: isolated, stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  let id = 0;
  const pending = new Map();
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const fail = (error) => {
    for (const { reject, timer } of pending.values()) { clearTimeout(timer); reject(error); }
    pending.clear();
  };
  child.stderr.on('data', (chunk) => { stderr = (stderr + String(chunk)).slice(-8192); });
  child.on('error', fail);
  child.stdin.on('error', fail);
  exited = new Promise((resolve) => child.once('close', (code) => { fail(Error(`MCP exited ${code}: ${stderr}`)); resolve(code); }));
  lines.on('line', (line) => {
    try {
      const message = JSON.parse(line);
      const request = pending.get(message.id);
      if (!request) return;
      clearTimeout(request.timer); pending.delete(message.id);
      if (message.error || message.result?.isError) request.reject(Error(JSON.stringify(message)));
      else request.resolve(message.result);
    } catch (error) { fail(error); }
  });
  const send = (message) => child.stdin.write(JSON.stringify(message) + '\n');
  const request = (method, params = {}) => new Promise((resolve, reject) => {
    const next = ++id;
    const timer = setTimeout(() => { pending.delete(next); reject(Error(`MCP timeout: ${method}; ${stderr}`)); }, 30000);
    pending.set(next, { resolve, reject, timer });
    send({ jsonrpc: '2.0', id: next, method, params });
  });
  const call = async (name, args) => (await request('tools/call', { name, arguments: args })).structuredContent;
  const initialized = await request('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'zencoder-settings-smoke', version: '1.0.0' } });
  assert.equal(initialized.serverInfo.name, 'knolo');
  assert.equal(initialized.serverInfo.version, '0.2.6');
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const tools = (await request('tools/list')).tools.map((item) => item.name).sort();
  assert.deepEqual(tools, ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify']);
  const status = await call('knolo_status', {});
  assert.ok(status);
  const verified = await call('knolo_verify', { imageId: 'glama-demo' });
  assert.equal(verified.results[0].valid, true);
  assert.equal(verified.results[0].stateRoot, pins.stateRoot);
  const search = await call('knolo_search', { query: 'enterprise refunds', imageIds: ['glama-demo'] });
  const hit = search.hits.find((candidate) => /30 days/.test(candidate.excerpt));
  assert.ok(hit, 'Expected the known synthetic refunds excerpt');
  assert.equal(hit.stateRoot, pins.stateRoot);
  const single = await call('knolo_get', { imageId: hit.imageId, objectId: hit.objectId, stateRoot: hit.stateRoot });
  assert.equal(single.objectId, hit.objectId);
  assert.equal(single.stateRoot, pins.stateRoot);
  assert.match(single.content, /Annual enterprise refunds are available within 30 days/);
  assert.equal(search.receipts.length, 1);
  const receiptId = search.receipts[0].receiptId;
  assert.match(receiptId, /^qr_[a-f0-9]{24}$/);
  const auditFile = `${receiptId}.json`;
  assert.ok((await readdir(auditDir)).includes(auditFile));
  const audit = await json(path.join(auditDir, auditFile));
  assert.equal(audit.receiptId, receiptId);
  assert.equal(audit.stateRoot, pins.stateRoot);
  assert.equal(audit.query, 'enterprise refunds');
  assert.ok(audit.returned.some((span) => span.objectId === hit.objectId));
  child.stdin.end();
  const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
  try { assert.equal(await exited, 0, stderr); } finally { clearTimeout(timer); lines.close(); }
  console.log(JSON.stringify({ ok: true, hostConfig: 'Zencoder VS Code settings', serverVersion: initialized.serverInfo.version,
    tools, pinVerified: true, retrievedFixture: true, receiptPersisted: true, wrongPinFailedClosed: true,
    missingConfigFailedClosed: true, duplicateProtected: true, modelCalled: false, liveIDE: false }, null, 2));
} finally {
  if (child && child.exitCode === null) { child.kill(); if (exited) await exited; }
  await rm(root, { recursive: true, force: true });
}
