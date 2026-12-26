// Offline smoke test for examples/mistral-vibe/config.toml.
// Validates the Mistral Vibe [[mcp_servers]] TOML table, runs the workspace
// @knolo/mcp stdio server against the pinned examples/glama image, checks
// initialize, tools/list, knolo_status, knolo_search + receipt creation,
// knolo_verify, and confirms missing or relative config paths fail closed.
// Usage: node examples/mistral-vibe/smoke.mjs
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

function parseVibeToml(raw) {
  const servers = [];
  let current = null;
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    if (line === '[[mcp_servers]]') {
      current = {};
      servers.push(current);
      continue;
    }
    assert.ok(current, `Unexpected line before [[mcp_servers]]: ${line}`);
    const eq = line.indexOf('=');
    assert.ok(eq > 0, `Malformed TOML assignment: ${line}`);
    const key = line.slice(0, eq).trim();
    const valText = line.slice(eq + 1).trim();
    current[key] = JSON.parse(valText);
  }
  return servers;
}

const tomlText = await readFile(path.join(here, 'config.toml'), 'utf8');
const servers = parseVibeToml(tomlText);
const server = servers.find((entry) => entry.name === 'knolo');
assert.ok(
  server,
  'config.toml must define [[mcp_servers]] with name = "knolo"'
);
assert.equal(server.transport, 'stdio', 'Mistral Vibe transport must be stdio');
assert.equal(server.command, 'npx', 'Mistral Vibe example must start npx');
assert.ok(
  Array.isArray(server.args) &&
    server.args[0] === '-y' &&
    server.args.includes('@knolo/mcp@0.2.6'),
  'Mistral Vibe example must pin @knolo/mcp@0.2.6'
);
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
assert.ok(
  configFlag >= 0 &&
    typeof exampleConfig === 'string' &&
    path.posix.isAbsolute(exampleConfig),
  'Mistral Vibe --config path must be absolute'
);

const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

const tmpRoot = await mkdtemp(
  path.join(os.tmpdir(), 'knolo-mistral-vibe-smoke-')
);
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const config = {
    agentId: 'mistral-vibe',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(demoDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demoDir, 'policy.json'),
        agents: ['mistral-vibe'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  // Fail-closed checks: missing and relative config paths must exit non-zero before serving.
  const missing = spawnSync(
    process.execPath,
    [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');
  assert.equal(missing.stdout, '', 'startup error must not pollute stdout');

  const relative = spawnSync(
    process.execPath,
    [bin, '--config', './relative-knolo-mcp.json'],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(relative.status, 0, 'relative config path must fail closed');
  assert.equal(relative.stdout, '', 'startup error must not pollute stdout');

  // Drive the local workspace MCP server over stdio.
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
        clientInfo: { name: 'mistral-vibe-smoke', version: '0.0.0' },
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
      assert.ok(toolNames.includes(name), `missing tool ${name}`);
    }

    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'knolo_status', arguments: {} },
    });
    const statusResp = await waitForId(3);
    assert.ok(!statusResp.error, 'knolo_status should succeed');
    assert.notEqual(statusResp.result?.isError, true);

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

    send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'knolo_verify',
        arguments: { imageId: 'glama-demo' },
      },
    });
    const verifyResp = await waitForId(5);
    assert.ok(!verifyResp.error, 'knolo_verify should succeed');
    assert.notEqual(verifyResp.result?.isError, true);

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
          host: 'mistral-vibe',
          tools: toolNames,
          receiptsWritten: auditFiles.length,
          missingConfigFailedClosed: true,
          relativeConfigFailedClosed: true,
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
