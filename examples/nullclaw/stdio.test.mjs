// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { fragment } from './fragment.mjs';

async function handbook(dir) {
  const policy = {
    version: 1,
    default: 'deny',
    rules: ['query', 'read'].map((action) => ({
      effect: 'allow',
      action,
      principal: 'mcp:reader',
      kind: 'chunk',
    })),
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'The violet shuttle leaves from bay seven.'
        ),
        meta: { namespace: 'transport' },
      },
    ],
  });
  const path = join(dir, 'timetable.v5');
  const policyPath = join(dir, 'policy.json');
  const auditDir = join(dir, 'audit');
  const config = join(dir, 'reader config.json');
  const mount = {
    id: 'timetable',
    path,
    policyPath,
    principal: 'mcp:reader',
    agents: ['mcp'],
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
  };
  await writeFile(path, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  await writeFile(config, JSON.stringify({ auditDir, mounts: [mount] }));
  return { config, auditDir, mount };
}

// Mirror the sequential line protocol in nullclaw/nullclaw@5f1cade0 src/mcp.zig.
// This client exercises the real server. It does not start the host or a model.
async function exercise({ command, args, timeout_ms }, mount, auditDir) {
  const server = spawn(command, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false,
    timeout: timeout_ms,
  });
  const closed = new Promise((resolve) => server.once('close', resolve));
  let diagnostic = '';
  server.stderr.setEncoding('utf8');
  server.stderr.on('data', (s) => {
    diagnostic += s;
  });
  server.on('error', (e) => {
    diagnostic += e.message;
  });
  server.stdin.on('error', (e) => {
    diagnostic += e.message;
  });
  const lines = createInterface({ input: server.stdout, crlfDelay: Infinity });
  const messages = lines[Symbol.asyncIterator]();
  let id = 0;
  function send(fields) {
    server.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...fields }) + '\n');
  }
  async function request(method, params) {
    send({ id: ++id, method, params });
    const line = await messages.next();
    assert.ok(!line.done, method + ' ended early: ' + diagnostic);
    const reply = JSON.parse(line.value);
    assert.equal(reply.jsonrpc, '2.0');
    assert.equal(reply.id, id, 'Expected one response per request');
    assert.equal(reply.error, undefined, JSON.stringify(reply.error));
    return reply.result;
  }
  async function call(name, input = {}) {
    const result = await request('tools/call', { name, arguments: input });
    assert.notEqual(result.isError, true, result.content[0].text);
    // NullClaw consumes the text block. Validate that surface independently.
    assert.equal(result.content[0].type, 'text');
    return JSON.parse(result.content[0].text);
  }
  try {
    const hello = await request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'nullclaw', version: '0.0.0' },
    });
    assert.equal(hello.serverInfo.name, 'knolo');
    assert.equal(hello.protocolVersion, '2024-11-05');
    send({ method: 'notifications/initialized' });
    const { tools } = await request('tools/list', {});
    assert.deepEqual(tools.map((tool) => tool.name).sort(), [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]);
    const { mounts } = await call('knolo_status');
    assert.equal(mounts[0].status, 'ready');
    assert.equal(mounts[0].imageId, mount.id);
    assert.equal(mounts[0].stateRoot, mount.stateRoot);
    const { hits, receipts } = await call('knolo_search', {
      query: 'violet shuttle',
      limit: 1,
    });
    assert.equal(hits.length, 1);
    assert.match(hits[0].excerpt, /bay seven/);
    assert.equal(hits[0].stateRoot, mount.stateRoot);
    const page = await call('knolo_get', {
      imageId: mount.id,
      objectId: hits[0].objectId,
      stateRoot: mount.stateRoot,
    });
    assert.equal(page.content, hits[0].excerpt);
    const { results } = await call('knolo_verify');
    assert.equal(results[0].valid, true);
    assert.equal(receipts.length, 1);
    const record = join(auditDir, receipts[0].receiptId + '.json');
    const receipt = JSON.parse(await readFile(record, 'utf8'));
    assert.equal(receipt.caller.agentId, 'mcp');
    assert.equal(receipt.caller.sessionId, 'nullclaw');
  } finally {
    server.stdin.end();
    lines.close();
    if (server.exitCode === null) server.kill();
    await closed;
  }
}

test('NullClaw launch settings serve a pinned local image over stdio', async (t) => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'nullclaw $ demo ')));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const { config, auditDir, mount } = await handbook(dir);
  const { mcp_servers } = await fragment(config);
  const server = mcp_servers.knolo;
  assert.equal(server.transport, 'stdio');
  assert.equal(server.command, process.execPath);
  assert.equal(server.timeout_ms, 30000);
  assert.deepEqual(server.args.slice(1), ['--config', config]);
  await exercise(server, mount, auditDir);
});

// Opt in with a trusted local executable. Never load the user's settings.
test(
  'NullClaw CLI discovers the timetable tools in an isolated home',
  {
    skip: !process.env.NULLCLAW_BIN || process.platform === 'win32',
  },
  async (t) => {
    const bin = process.env.NULLCLAW_BIN;
    assert.ok(isAbsolute(bin), 'Set NULLCLAW_BIN to an absolute path');
    const home = await realpath(
      await mkdtemp(join(tmpdir(), 'nullclaw $ home '))
    );
    t.after(() => rm(home, { recursive: true, force: true }));
    const { config } = await handbook(home);
    const settings = await fragment(config);
    const folder = join(home, '.nullclaw');
    await mkdir(folder);
    await writeFile(join(folder, 'config.json'), JSON.stringify(settings));
    const result = spawnSync(bin, ['mcp', 'info', 'knolo', '--json'], {
      cwd: home,
      encoding: 'utf8',
      env: { HOME: home, PATH: '/usr/bin:/bin' },
      timeout: 45000,
    });
    assert.equal(result.status, 0, result.error?.message || result.stderr);
    const info = JSON.parse(result.stdout);
    assert.equal(info.name, 'knolo');
    assert.equal(info.transport, 'stdio');
    assert.deepEqual(info.args, settings.mcp_servers.knolo.args);
    assert.equal(info.tool_count, 4);
  }
);
