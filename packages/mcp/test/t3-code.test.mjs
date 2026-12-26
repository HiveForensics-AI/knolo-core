import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { openKnoloMcp } from '../dist/index.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const prepare = path.join(root, 'examples/t3-code/prepare.mjs');
const demo = path.join(root, 'examples/glama');
const bin = path.join(root, 'packages/mcp/bin/knolo-mcp.mjs');
const run = (args, cwd) =>
  spawnSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
  });

async function temporaryDirectory(t) {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo t3 '));
  t.after(() => rm(cwd, { force: true, recursive: true, maxRetries: 3 }));
  return cwd;
}

async function fixture(t) {
  const cwd = await temporaryDirectory(t);
  const directory = 'project één';
  const configPath = path.join(cwd, directory, 'knolo-mcp.json');
  const prepared = run([prepare, '--demo', directory], cwd);
  assert.equal(prepared.status, 0, prepared.stderr);
  const { mcpServers } = JSON.parse(prepared.stdout);
  const server = mcpServers['knolo-local'];
  assert.deepEqual(server, {
    command: process.execPath,
    args: [bin, '--config', configPath],
  });
  return { server, cwd, directory, configPath };
}

async function session(server, cwd, use) {
  const client = new Client({ name: 't3-smoke', version: '1.0' });
  try {
    await client.connect(new StdioClientTransport({ ...server, cwd }));
    const call = async (name, args = {}) => {
      const result = await client.callTool({ name, arguments: args });
      assert.notEqual(result.isError, true, JSON.stringify(result.content));
      return result.structuredContent;
    };
    return await use(client, call);
  } finally {
    await client.close();
  }
}

test('T3 Code command reopens a pinned hit in a fresh process from another directory', async (t) => {
  const { server, cwd, configPath } = await fixture(t);
  const { stateRoot } = JSON.parse(
    await readFile(path.join(demo, 'pins.json'), 'utf8')
  );
  const { hits, receipts } = await session(
    server,
    root,
    async (client, call) => {
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map((tool) => tool.name).sort(), [
        'knolo_get',
        'knolo_search',
        'knolo_status',
        'knolo_verify',
      ]);
      assert.ok(tools.every((tool) => tool.annotations?.readOnlyHint));
      const { mounts } = await call('knolo_status');
      assert.equal(mounts[0].status, 'ready');
      assert.equal(mounts[0].stateRoot, stateRoot);
      const { results } = await call('knolo_verify');
      assert.equal(results[0].valid, true);
      return call('knolo_search', { query: 'enterprise refunds' });
    }
  );
  assert.equal(hits.length, 1);
  const [hit] = hits;
  assert.equal(hit.imageId, 'glama-demo');
  assert.equal(hit.stateRoot, stateRoot);
  assert.match(hit.excerpt, /Annual enterprise refunds/);

  // T3 can reuse its tool list between sessions. Start with get, without
  // listing tools or searching again, in a new server process.
  const got = await session(server, cwd, (_, call) =>
    call('knolo_get', {
      imageId: hit.imageId,
      objectId: hit.objectId,
      stateRoot: hit.stateRoot,
    })
  );
  assert.equal(
    got.content,
    await readFile(path.join(demo, 'docs/refunds.md'), 'utf8')
  );

  const { receiptId } = receipts[0];
  assert.match(receiptId, /^qr_[a-f0-9]{24}$/);
  const audit = path.join(
    path.dirname(configPath),
    'audit',
    receiptId + '.json'
  );
  const receipt = JSON.parse(await readFile(audit, 'utf8'));
  assert.equal(receipt.caller.agentId, 't3-code');
  const { service } = await openKnoloMcp(configPath);
  await service.verifyReceipt(receiptId);
});

test('T3 Code setup leaves an existing project directory alone', async (t) => {
  const { cwd, directory, configPath } = await fixture(t);
  await writeFile(configPath, 'existing project');
  const again = run([prepare, '--demo', directory], cwd);
  assert.equal(again.status, 1);
  assert.match(again.stderr, /EEXIST/);
  assert.equal(again.stdout, '');
  assert.equal(await readFile(configPath, 'utf8'), 'existing project');
});

test('T3 Code setup also accepts an existing config without changing it', async (t) => {
  const { server, cwd, configPath } = await fixture(t);
  const before = await readFile(configPath);
  const result = run(
    [prepare, '--config', path.relative(cwd, configPath)],
    cwd
  );
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).mcpServers['knolo-local'], server);
  assert.deepEqual(await readFile(configPath), before);
  assert.deepEqual(
    await readdir(path.join(path.dirname(configPath), 'audit')),
    []
  );

  await writeFile(configPath, '{}');
  const invalid = run([prepare, '--config', configPath], cwd);
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, '');
});

test('T3 Code setup refuses paths subject to environment expansion before writing', async (t) => {
  const cwd = await temporaryDirectory(t);
  const result = run([prepare, '--demo', 'project-${WORKSPACE}'], cwd);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /expand/);
  assert.equal(result.stdout, '');
  assert.deepEqual(await readdir(cwd), []);
});

test('T3 Code command rejects a stale image pin before serving', async (t) => {
  const { server, cwd, configPath } = await fixture(t);
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  config.mounts[0].sha256 = '0'.repeat(64);
  await writeFile(configPath, JSON.stringify(config));
  const result = run(server.args, cwd);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /IMAGE_INVALID.*SHA-256/);
});
