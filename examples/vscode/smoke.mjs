// Offline smoke test for examples/vscode/.vscode/mcp.json.
// Validates the VS Code / GitHub Copilot MCP config schema (`servers.<name>`
// with `type: "stdio"`), runs the workspace @knolo/mcp stdio server against
// the pinned examples/glama fixture image, verifies initialize, tools/list,
// knolo_status, knolo_verify, knolo_search + receipt creation, and knolo_get,
// and confirms a missing config fails closed.
// Usage: node examples/vscode/smoke.mjs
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

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

const example = JSON.parse(
  await readFile(path.join(here, '.vscode/mcp.json'), 'utf8')
);
assert.equal(
  example?.mcpServers,
  undefined,
  'VS Code .vscode/mcp.json must use top-level servers, not mcpServers'
);
const server = example?.servers?.knolo;
assert.ok(server, '.vscode/mcp.json must define servers.knolo');
assert.equal(server.type, 'stdio', 'VS Code server entry must use type stdio');
assert.equal(server.command, 'npx', 'VS Code example must start npx');
assert.ok(
  Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.4'),
  'VS Code example must pin @knolo/mcp@0.2.4'
);
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
assert.ok(
  configFlag >= 0 &&
    typeof exampleConfig === 'string' &&
    path.posix.isAbsolute(exampleConfig),
  'VS Code --config path must be absolute'
);

const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-vscode-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const config = {
    agentId: 'vscode-copilot',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(demoDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demoDir, 'policy.json'),
        agents: ['vscode-copilot'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, JSON.stringify(config, null, 2) + '\n');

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

  const send = (payload) => {
    child.stdin.write(JSON.stringify(payload) + '\n');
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
              'Timed out waiting for MCP response id=' +
                id +
                '. stderr=' +
                stderrBuf
            )
          );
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
        clientInfo: { name: 'vscode-copilot-smoke', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await waitForId(2);
    const toolNames = (listResp.result?.tools ?? []).map((t) => t.name).sort();
    for (const name of [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]) {
      assert.ok(toolNames.includes(name), 'missing tool ' + name);
    }

    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'knolo_status', arguments: {} },
    });
    const statusResp = await waitForId(3);
    assert.ok(!statusResp.error, 'knolo_status should succeed');

    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
    });
    const verifyResp = await waitForId(4);
    assert.ok(!verifyResp.error, 'knolo_verify should succeed');
    const verifyText = (verifyResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    assert.ok(
      verifyText.includes(pins.stateRoot),
      'knolo_verify must report the pinned stateRoot'
    );

    send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { imageId: 'glama-demo', query: 'refunds', limit: 3 },
      },
    });
    const searchResp = await waitForId(5);
    assert.ok(!searchResp.error, 'knolo_search should succeed');
    const searchText = (searchResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    assert.match(
      searchText,
      /qr_[a-f0-9]{24}/,
      'search must return a qr_ receipt'
    );
    const parsedSearch = JSON.parse(searchText);
    assert.ok(
      Array.isArray(parsedSearch.hits) && parsedSearch.hits.length > 0,
      'knolo_search must return at least one hit'
    );
    const firstHit = parsedSearch.hits[0];

    send({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'knolo_get',
        arguments: {
          imageId: firstHit.imageId,
          objectId: firstHit.objectId,
          stateRoot: firstHit.stateRoot,
        },
      },
    });
    const getResp = await waitForId(6);
    assert.ok(!getResp.error, 'knolo_get should succeed');
    const getText = (getResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    assert.ok(
      getText.includes(firstHit.objectId),
      'knolo_get must return the requested objectId'
    );

    const auditFiles = (await readdir(auditDir)).filter((name) =>
      /^qr_[a-f0-9]{24}\.json$/.test(name)
    );
    assert.ok(
      auditFiles.length >= 1,
      'auditDir must contain a qr_ receipt file'
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          host: 'vscode-copilot',
          tools: toolNames,
          verifiedStateRoot: pins.stateRoot,
          receiptsWritten: auditFiles.length,
          fetchedObjectId: firstHit.objectId,
          missingConfigFailedClosed: true,
        },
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
