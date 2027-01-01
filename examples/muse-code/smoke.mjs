// Run after building @knolo/core and @knolo/mcp. No npx or model is needed.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { checkHost } from './host.mjs';

const { values } = parseArgs({
  options: { muse: { type: 'string' }, keep: { type: 'boolean' } },
});
const here = path.dirname(fileURLToPath(import.meta.url));
const demo = path.resolve(here, '../glama');
const bin = path.resolve(here, '../../packages/mcp/bin/knolo-mcp.mjs');
const names = ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify'];
const read = async (file) => JSON.parse(await readFile(file, 'utf8'));
const save = (file, obj) =>
  writeFile(file, JSON.stringify(obj, null, 2) + '\n', { flag: 'wx' });
const template = await read(path.join(here, 'mcp.json'));
assert.deepEqual(template, {
  mcpServers: {
    knolo: {
      command: 'npx',
      args: ['-y', '@knolo/mcp@0.2.7', '--config', '/absolute/knolo-mcp.json'],
    },
  },
});
const pins = await read(path.join(demo, 'pins.json'));

async function query(server, auditDir) {
  const client = new Client({ name: 'muse-code-smoke', version: '1.0.0' });
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true, name);
    return result.structuredContent;
  };
  try {
    await client.connect(new StdioClientTransport(server));
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name).sort(), names);
    assert(tools.every((tool) => tool.annotations?.readOnlyHint === true));
    const { mounts } = await call('knolo_status');
    assert.equal(mounts[0].stateRoot, pins.stateRoot);
    assert.equal(mounts[0].status, 'ready');
    assert.equal((await call('knolo_verify')).results[0].valid, true);
    const { hits } = await call('knolo_search', {
      imageId: 'glama-demo',
      query: 'enterprise refunds',
      limit: 1,
    });
    assert.equal(hits.length, 1);
    const { objectId, receiptId, stateRoot } = hits[0];
    assert.equal(stateRoot, pins.stateRoot);
    assert.match(receiptId, /^qr_[0-9a-f]{24}$/);
    const { content } = await call('knolo_get', {
      imageId: 'glama-demo',
      objectId,
      stateRoot,
    });
    assert.match(
      content,
      /Annual enterprise refunds are available within 30 days/
    );
    const receipt = await read(path.join(auditDir, receiptId + '.json'));
    assert.equal(receipt.caller.agentId, 'muse-code');
    assert.equal(receipt.returned[0].objectId, objectId);
    return receiptId;
  } finally {
    await client.close();
  }
}

const root = await mkdtemp(path.join(os.tmpdir(), 'knolo muse-'));
let keep = false;
try {
  const project = path.join(root, 'project');
  const auditDir = path.join(root, 'audit');
  const config = path.join(root, 'knolo-mcp.json');
  await mkdir(project);
  await mkdir(auditDir);
  const mount = {
    id: 'glama-demo',
    path: path.join(demo, 'demo.v5'),
    policyPath: path.join(demo, 'policy.json'),
    ...pins,
    agents: ['muse-code'],
    principal: 'mcp:reader',
  };
  const settings = { agentId: 'muse-code', auditDir, mounts: [mount] };
  await save(config, settings);

  // Replace only the npm launch step and the placeholder. Paths stay separate
  // arguments even when the executable, checkout or temp directory has spaces.
  const entry = template.mcpServers.knolo;
  entry.command = process.execPath;
  entry.args = [bin, entry.args[2], config];
  const file = path.join(project, '.mcp.json');
  await save(file, template);
  const server = (await read(file)).mcpServers.knolo;
  const receiptId = await query(server, auditDir);

  const wrong = path.join(root, 'wrong-pin.json');
  await save(wrong, {
    ...settings,
    mounts: [{ ...mount, sha256: '00'.repeat(32) }],
  });
  const rejected = spawnSync(server.command, [bin, '--config', wrong], {
    encoding: 'utf8',
    timeout: 15000,
    windowsHide: true,
  });
  if (rejected.error) throw rejected.error;
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /IMAGE_INVALID/);
  assert.equal(rejected.stdout, '');
  await rm(wrong);

  if (values.keep || values.muse !== undefined) {
    // Bound project discovery to this new folder, never the caller's checkout.
    execFileSync('git', ['init', '-q', '--template=', project], {
      env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot },
      windowsHide: true,
    });
  }
  if (values.muse !== undefined) await checkHost(values.muse, project, names);
  keep = Boolean(values.keep);
  console.log(
    JSON.stringify(
      {
        tools: names,
        receiptId,
        wrongPinRejected: true,
        hostDiscovery:
          values.muse === undefined ? 'not run' : 'echo + negative control',
        ...(keep ? { project, removeAfterUse: root } : {}),
      },
      null,
      2
    )
  );
} finally {
  if (!keep) await rm(root, { recursive: true, force: true, maxRetries: 3 });
}
