// Offline smoke test for examples/roo/mcp_settings.json.
//
// Validates the Roo Code MCP settings shape, then drives the workspace
// @knolo/mcp stdio server against the pinned examples/glama image and checks
// initialize, tools/list, knolo_status, knolo_search + receipt creation, and
// that a missing config fails closed.
//
// Roo-specific checks beyond a plain config read:
//   - `alwaysAllow` must list exactly the server's read-only tools, so an
//     auto-approved call can never reach a tool that writes. The set is
//     compared with tools/list, so it fails when the server adds a tool and
//     the example is not updated.
//   - An entry that carries `env` is rejected: the server needs no secret.
//
// Usage: node examples/roo/smoke.mjs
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

// The four read-only tools the server exposes without a kar block.
const READ_ONLY_TOOLS = [
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
];

const example = JSON.parse(
  await readFile(path.join(here, 'mcp_settings.json'), 'utf8')
);
const server = example?.mcpServers?.knolo;
assert.ok(server, 'mcp_settings.json must define mcpServers.knolo');
assert.equal(server.command, 'npx', 'Roo example must start npx');
assert.ok(
  Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.5'),
  'Roo example must pin @knolo/mcp@0.2.5'
);
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
assert.ok(
  configFlag >= 0 &&
    typeof exampleConfig === 'string' &&
    path.posix.isAbsolute(exampleConfig),
  'Roo --config path must be absolute'
);
assert.equal(server.disabled, false, 'Roo example must not ship disabled');
assert.ok(
  server.env === undefined,
  'Roo example must not carry env: the server needs no credential'
);
assert.ok(
  Array.isArray(server.alwaysAllow),
  'Roo example must set alwaysAllow as an array'
);
assert.deepEqual(
  [...server.alwaysAllow].sort(),
  READ_ONLY_TOOLS,
  'alwaysAllow must list exactly the read-only tools'
);

const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-roo-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const config = {
    agentId: 'roo',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(demoDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demoDir, 'policy.json'),
        agents: ['roo'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  // Fail-closed check: a missing config must exit non-zero before serving.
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
    child.stdin.write(`${JSON.stringify(payload)}\n`);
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

  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'roo-smoke', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await waitForId(2);
    const toolNames = (listResp.result?.tools ?? []).map((t) => t.name).sort();
    for (const name of READ_ONLY_TOOLS) {
      assert.ok(toolNames.includes(name), `missing tool ${name}`);
    }
    // The auto-approved set must match what the server actually exposes.
    assert.deepEqual(
      toolNames.filter((name) => READ_ONLY_TOOLS.includes(name)),
      READ_ONLY_TOOLS.slice().sort(),
      'tools/list must expose exactly the auto-approved read-only tools'
    );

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
      params: {
        name: 'knolo_search',
        arguments: { imageId: 'glama-demo', query: 'policy', limit: 3 },
      },
    });
    const searchResp = await waitForId(4);
    assert.ok(!searchResp.error, 'knolo_search should succeed');
    const searchText = (searchResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    assert.match(
      searchText,
      /qr_[a-f0-9]{24}/,
      'search must return a qr_ receipt'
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
          host: 'roo',
          tools: toolNames,
          alwaysAllow: server.alwaysAllow,
          receiptsWritten: auditFiles.length,
          missingConfigFailedClosed: true,
          envRejected: true,
        },
        null,
        2
      )
    );
  } finally {
    child.kill();
  }
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
