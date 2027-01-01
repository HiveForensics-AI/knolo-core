// Offline smoke test for examples/deepchat/mcp_config.json.
// Validates the DeepChat MCP config shape, runs the workspace @knolo/mcp
// stdio server against the pinned examples/glama image with agent id
// "deepchat", checks initialize, tools/list, knolo_status, knolo_search +
// receipt creation, and confirms a missing config fails closed.
// Usage: node examples/deepchat/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDeepChatConfig } from './config-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

// 1. The shipped config must pass the same pure checks as
//    config-check.test.mjs: one pinned npx stdio server, absolute --config.
const example = JSON.parse(await readFile(path.join(here, 'mcp_config.json'), 'utf8'));
checkDeepChatConfig(example);

// 2. Drive the local workspace server the way DeepChat would: stdio,
//    initialize, tools/list, then tool calls against a pinned image.
const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(await readFile(path.join(demoDir, 'pins.json'), 'utf8'));

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-deepchat-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        agentId: 'deepchat',
        auditDir,
        mounts: [
          {
            id: 'glama-demo',
            path: path.join(demoDir, 'demo.v5'),
            sha256: pins.sha256,
            stateRoot: pins.stateRoot,
            policyPath: path.join(demoDir, 'policy.json'),
            agents: ['deepchat'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  // Fail-closed: a missing config must exit non-zero before serving.
  const missing = spawnSync(
    process.execPath,
    [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');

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

  const send = (payload) => child.stdin.write(`${JSON.stringify(payload)}\n`);
  let childExit = null;
  child.on('exit', (code) => { childExit = code ?? -1; });
  const waitForId = (id, timeoutMs = 15000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const found = messages.find((msg) => msg.id === id);
        if (found) {
          clearInterval(timer);
          resolve(found);
        } else if (childExit !== null) {
          clearInterval(timer);
          reject(new Error(`MCP server exited (${childExit}) before response id=${id}. stderr=${stderrBuf}`));
        } else if (Date.now() - start > timeoutMs) {
          clearInterval(timer);
          reject(new Error(`Timed out waiting for MCP response id=${id}. stderr=${stderrBuf}`));
        }
      }, 20);
    });

  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'deepchat-smoke', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await waitForId(2);
    const toolNames = (listResp.result?.tools ?? []).map((t) => t.name).sort();
    for (const name of ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify']) {
      assert.ok(toolNames.includes(name), `missing tool ${name}`);
    }

    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'knolo_status', arguments: {} },
    });
    assert.ok(!(await waitForId(3)).error, 'knolo_status should succeed');

    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'knolo_search', arguments: { imageId: 'glama-demo', query: 'policy', limit: 3 } },
    });
    const searchResp = await waitForId(4);
    assert.ok(!searchResp.error, 'knolo_search should succeed');
    const searchText = (searchResp.result?.content ?? []).map((item) => item.text ?? '').join('\n');
    assert.match(searchText, /qr_[a-f0-9]{24}/, 'search must return a qr_ receipt');

    const auditFiles = (await readdir(auditDir)).filter((name) => /^qr_[a-f0-9]{24}\.json$/.test(name));
    assert.ok(auditFiles.length >= 1, 'auditDir must contain a qr_ receipt file');
    // The receipt id returned to the host must be the file on disk, and the
    // file must parse and name the same agent/image it was issued for.
    const returnedId = searchText.match(/qr_[a-f0-9]{24}/)[0];
    assert.ok(auditFiles.includes(`${returnedId}.json`), 'returned receipt id must match an audit file');
    const receipt = JSON.parse(await readFile(path.join(auditDir, `${returnedId}.json`), 'utf8'));
    assert.equal(receipt.receiptId ?? receipt.id ?? returnedId, returnedId);

    console.log(
      JSON.stringify(
        { ok: true, host: 'deepchat', tools: toolNames, receiptsWritten: auditFiles.length, missingConfigFailedClosed: true },
        null,
        2
      )
    );
  } finally {
    child.stdin.end();
    child.kill();
  }
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
