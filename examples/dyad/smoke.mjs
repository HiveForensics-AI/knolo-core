// Offline smoke test for examples/dyad/server.json.
// Validates the Dyad CreateMcpServer stdio input, then runs the workspace
// @knolo/mcp stdio server against the pinned examples/glama image and checks the
// read-only contract a Dyad chat relies on: initialize, tools/list,
// knolo_status, knolo_search, knolo_get, knolo_verify, a qr_ receipt on disk,
// and fail-closed behaviour for a missing config.
//
// Node.js built-ins only. Does not call npx, does not touch the network,
// does not start Dyad or call a model.
// Usage: node examples/dyad/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildStdioTransportOptions, publishedServerJson } from './server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

const example = JSON.parse(
  await readFile(path.join(here, 'server.json'), 'utf8')
);
assert.deepEqual(example, publishedServerJson());
const transportOpts = buildStdioTransportOptions(example);
assert.equal(transportOpts.command, 'npx');

const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

const payload = (resp) => {
  if (resp?.result?.structuredContent) return resp.result.structuredContent;
  const text = (resp?.result?.content ?? [])
    .map((item) => item.text ?? '')
    .join('\n');
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-dyad-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const config = {
    agentId: 'dyad',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(demoDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demoDir, 'policy.json'),
        agents: ['dyad'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const missing = spawnSync(
    process.execPath,
    [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');

  // Drive the local workspace MCP server with the command/args shape passed
  // into Dyad's StdioClientTransport (Node executable + --config in CI so no
  // registry fetch is needed). In Dyad desktop the command comes from the
  // saved plugin row; here we mirror it with the local bin path.
  const child = spawn(process.execPath, [bin, '--config', configPath], {
    cwd: repoRoot,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdoutBuf = '';
  let stderrBuf = '';
  const messages = [];
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('{')) messages.push(JSON.parse(trimmed));
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuf += chunk;
  });

  const send = (msg) => {
    child.stdin.write(`${JSON.stringify(msg)}\n`);
  };
  const waitForId = (id, timeoutMs = 15000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
          return;
        }
        if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(
            new Error(
              `Timed out waiting for MCP response id=${id}. stderr=${stderrBuf}`
            )
          );
        }
      }, 20);
    });

  let nextId = 10;
  const callTool = async (name, args) => {
    const id = nextId++;
    send({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name, arguments: args },
    });
    const resp = await waitForId(id);
    assert.ok(!resp.error, `${name} must not return a JSON-RPC error`);
    assert.ok(!resp.result?.isError, `${name} must not return a tool error`);
    return resp;
  };

  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'dyad-smoke', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });

    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await waitForId(2);
    const toolNames = (listResp.result?.tools ?? []).map((t) => t.name).sort();
    assert.deepEqual(toolNames, [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]);

    const status = payload(await callTool('knolo_status', {}));
    assert.ok(Array.isArray(status?.mounts));
    const mount = status.mounts.find((m) => m.imageId === 'glama-demo');
    assert.ok(mount);
    assert.equal(mount.stateRoot, pins.stateRoot);

    const search = payload(
      await callTool('knolo_search', {
        query: 'knolo',
        imageIds: ['glama-demo'],
        limit: 3,
      })
    );
    assert.ok(Array.isArray(search?.hits) && search.hits.length > 0);
    assert.equal(search.receipts?.[0]?.stateRoot, pins.stateRoot);
    const hit = search.hits[0];

    const got = payload(
      await callTool('knolo_get', {
        imageId: hit.imageId ?? 'glama-demo',
        objectId: hit.objectId,
        stateRoot: hit.stateRoot ?? pins.stateRoot,
      })
    );
    assert.equal(got?.objectId, hit.objectId);
    assert.equal(got.stateRoot, pins.stateRoot);

    const verify = payload(
      await callTool('knolo_verify', { imageId: 'glama-demo' })
    );
    const verdict = verify?.results?.[0];
    assert.ok(verdict);
    assert.equal(verdict.valid, true);
    assert.equal(verdict.byteSha256, pins.sha256);

    const auditFiles = (await readdir(auditDir)).filter((name) =>
      /^qr_[a-f0-9]{24}\.json$/.test(name)
    );
    assert.ok(auditFiles.length >= 1);

    console.log(
      JSON.stringify({
        ok: true,
        host: 'dyad',
        transport: 'stdio',
        tools: toolNames,
        hits: search.hits.length,
        verifyValid: verdict.valid,
        receiptsWritten: auditFiles.length,
        modelCalled: false,
      })
    );
  } finally {
    child.stdin.end();
    child.kill();
  }
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
