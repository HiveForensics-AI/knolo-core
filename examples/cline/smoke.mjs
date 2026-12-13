// Offline smoke test for examples/cline/cline_mcp_settings.json.
// Validates the Cline stdio MCP config shape, runs the workspace @knolo/mcp
// server against the pinned examples/glama image, checks initialize,
// tools/list, knolo_status, knolo_verify, knolo_search + receipt creation,
// and knolo_get, and confirms a missing config fails closed.
// Usage: node examples/cline/smoke.mjs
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
  await readFile(path.join(here, 'cline_mcp_settings.json'), 'utf8')
);
const server = example?.mcpServers?.knolo;
assert.ok(server, 'cline_mcp_settings.json must define mcpServers.knolo');
assert.equal(server.command, 'npx', 'Cline example must start npx');
assert.equal(server.disabled, false, 'Cline example must be enabled');
assert.ok(
  Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.4'),
  'Cline example must pin @knolo/mcp@0.2.4'
);
assert.ok(
  Array.isArray(server.autoApprove) &&
    server.autoApprove.every((tool) =>
      ['knolo_status', 'knolo_verify'].includes(tool)
    ),
  'Cline autoApprove should only list read-only health/pin tools'
);
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
assert.ok(
  configFlag >= 0 &&
    typeof exampleConfig === 'string' &&
    path.posix.isAbsolute(exampleConfig),
  'Cline --config path must be absolute'
);

const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-cline-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const config = {
    agentId: 'cline',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(demoDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demoDir, 'policy.json'),
        agents: ['cline'],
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
        clientInfo: { name: 'cline-smoke', version: '0.0.0' },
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
    assert.ok(!(await waitForId(3)).error, 'knolo_status should succeed');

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
      'knolo_verify must include stateRoot'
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
    const firstHit = parsedSearch.hits[0];
    assert.ok(firstHit, 'knolo_search must return at least one hit');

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
          host: 'cline',
          tools: toolNames,
          receiptsWritten: auditFiles.length,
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
