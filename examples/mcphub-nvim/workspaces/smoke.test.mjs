// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { checkEntry, probe, workspace } from './workspace.mjs';

const cli = fileURLToPath(new URL('./workspace.mjs', import.meta.url));
const save = (file, value) => writeFileSync(file, JSON.stringify(value));

// A protocol fixture, not a Knolo implementation. No mounts or receipts are created.
const fake = `
  import { readFileSync } from 'node:fs';
  import { createInterface } from 'node:readline';
  if (process.argv[2] !== '--config' || process.argv.length !== 4) process.exit(1);
  const { mode, mounts } = JSON.parse(readFileSync(process.argv[3], 'utf8'));
  const send = x => console.log(JSON.stringify({ jsonrpc: '2.0', ...x }));
  const methods = ['initialize', 'notifications/initialized', 'tools/list', 'tools/call'];
  const names = ['knolo_get', 'knolo_verify', 'knolo_search', 'knolo_status', 'knolo_kar_verify'];
  for await (const line of createInterface({ input: process.stdin })) {
    const { id, method, params } = JSON.parse(line);
    if (methods.shift() !== method) process.exit(2);
    if (mode === 'hang') continue;
    if (mode === 'startup-error') process.exit(3);
    if (mode === 'noise') console.log('this is not a frame');
    if (method === 'initialize') {
      send({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} } } });
    } else if (method === 'tools/list') {
      send({ method: 'notifications/tools/list_changed' });
      if (mode === 'missing') names.shift();
      send({ id, result: { tools: names.map(name => ({ name })) } });
    } else if (method === 'tools/call') {
      if (params.name !== 'knolo_status' || Object.keys(params.arguments).length) process.exit(4);
      const rows = mounts.filter(m => m.agents.includes('mcp')).map(m => ({
        imageId: m.id, stateRoot: m.stateRoot, status: 'ready',
      })).reverse();
      if (mode === 'wrong-root') rows[0].stateRoot = 'sha256-' + 'e'.repeat(64);
      if (mode === 'wrong-id') rows[0].imageId = 'other';
      if (mode === 'unready') rows[0].status = 'missing';
      if (mode === 'extra') rows.push(rows[0]);
      if (mode === 'duplicate') rows[1] = rows[0];
      send({ id, result: { structuredContent: { mounts: rows }, isError: mode === 'denied', content: [{type:'text',text:'PRIVATE_FIXTURE'}] } });
    }
  }
  if (methods.length || mode === 'late-error') process.exit(5);
`;

function fixture(t, mode = 'ok', ch = 'a') {
  const dir = mkdtempSync(join(fileURLToPath(new URL('.', import.meta.url)), 'demo space '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const config = join(dir, 'mount 知识.json');
  const host = join(dir, 'servers.json');
  const pkg = join(dir, 'package.json');
  save(pkg, { name: '@knolo/mcp', version: '0.2.6', bin: { 'knolo-mcp': 'stub.mjs' } });
  writeFileSync(join(dir, 'stub.mjs'), fake);
  const mount = (id, byte, agent = 'mcp') => ({ id, stateRoot: 'sha256-' + byte.repeat(64), agents: [agent] });
  save(config, { mode, mounts: [
    mount('pitch', ch), mount('roster', ch === 'a' ? 'b' : 'd'), mount('hidden', 'f', 'elsewhere'),
  ] });
  return { dir, pkg, config, host, expected: workspace(dir, config) };
}

test('render and check in a path with spaces and Unicode, without leaking status text', t => {
  const { dir, config, host } = fixture(t);
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 15000 });
  const rendered = run('render', dir, config);
  assert.equal(rendered.status, 0, rendered.stderr);
  assert.equal(existsSync(host), false);
  const data = JSON.parse(rendered.stdout);
  const entry = data.mcpServers.knolo_workspace;
  assert.equal(entry.command, process.execPath);
  assert.deepEqual(entry.args.slice(1), ['--config', config]);
  assert.deepEqual(entry.enabled_tools, ['knolo_search', 'knolo_get', 'knolo_verify', 'knolo_status']);
  assert.deepEqual(entry.autoApprove, []);
  assert.equal(entry.custom_instructions.disabled, false);
  data.mcpServers.other = { command: 'never-run-this-command' };
  save(host, data);
  const checked = run('check', dir, config, host);
  assert.equal(checked.status, 0, checked.stderr);
  assert.match(checked.stdout, /Workspace pins match/);
  assert.doesNotMatch(checked.stdout + checked.stderr, /PRIVATE_FIXTURE/);
  assert.deepEqual(JSON.parse(readFileSync(host, 'utf8')), data);
});

test('reject a shadowed entry, broad approval, an extra tool or a different workspace', t => {
  const { expected } = fixture(t);
  assert.throws(() => checkEntry({ ...expected.settings, servers: {} }, expected), /Conflicting/);
  for (const change of [{ autoApprove: true }, { enabled_tools: ['*'] }, { args: ['elsewhere'] }]) {
    const edited = structuredClone(expected.settings);
    Object.assign(edited.mcpServers.knolo_workspace, change);
    assert.throws(() => checkEntry(edited, expected), /differs/);
  }
});

test('reject relative and interpolated paths, rebuild hooks and invisible mounts', t => {
  const { dir, config } = fixture(t);
  assert.throws(() => workspace(dir, 'local.json'), /absolute/);
  assert.throws(() => workspace(dir, join(dir, '${workspaceFolder}', 'file')), /placeholders/);
  save(config, { autoRebuild: {} });
  assert.throws(() => workspace(dir, config), /autoRebuild/);
  save(config, { agentId: 'other', mounts: [{ agents: ['mcp'] }] });
  assert.throws(() => workspace(dir, config), /No mount/);
});

test('the version pin and local bin boundary are enforced', t => {
  const { dir, pkg, config } = fixture(t);
  save(pkg, { name: '@knolo/mcp', version: '0.2.5', bin: 'stub.mjs' });
  assert.throws(() => workspace(dir, config), /0\.2\.6/);
  save(pkg, { name: '@knolo/mcp', version: '0.2.6', bin: '../workspace.mjs' });
  assert.throws(() => workspace(dir, config), /in the package/);
});

for (const [mode, reason] of [
  ['wrong-id', /identity/], ['wrong-root', /identity/], ['duplicate', /identity/],
  ['unready', /readiness/], ['extra', /visible mounts/],
  ['startup-error', /stopped/], ['missing', /Missing knolo_get/], ['denied', /status failed/],
  ['noise', /Invalid JSON/], ['late-error', /Unclean/], ['hang', /timed out/],
]) {
  test('stdio probe rejects ' + mode, async t => {
    await assert.rejects(probe(fixture(t, mode).expected, mode === 'hang' ? 250 : 5000), reason);
  });
}

test('pair accepts disjoint roots, rejects duplicate workspaces and crossed settings', t => {
  const a = fixture(t);
  const b = fixture(t, 'ok', 'c');
  save(a.host, a.expected.settings);
  save(b.host, workspace(a.dir, b.config).settings);
  const pair = (cfg, host) => spawnSync(process.execPath, [
    cli, 'pair', a.dir, a.config, a.host, cfg, host,
  ], { encoding: 'utf8', timeout: 15000 });
  const good = pair(b.config, b.host);
  assert.equal(good.status, 0, good.stderr);
  assert.match(good.stdout, /distinct pinned images/);
  assert.match(pair(a.config, a.host).stderr, /share an image root/);
  assert.match(pair(b.config, a.host).stderr, /differs/);
});
