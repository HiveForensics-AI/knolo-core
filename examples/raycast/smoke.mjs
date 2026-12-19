// Offline smoke test for examples/raycast/mcp-config.json.
// Validates the Raycast MCP config shape, checks fail-closed behavior for
// missing configs and mismatched sha256 pins, runs workspace @knolo/mcp over
// stdio against the pinned examples/glama image (initialize, tools/list,
// knolo_status, knolo_verify, knolo_search, knolo_get), and exports, verifies,
// and cites the live qr_ receipt via @knolo/cli.
// Usage: node examples/raycast/smoke.mjs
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
  await readFile(path.join(here, 'mcp-config.json'), 'utf8')
);
const server = example?.mcpServers?.knolo;
assert.ok(server, 'mcp-config.json must define mcpServers.knolo');
assert.equal(server.command, 'npx', 'Raycast example must start npx');
assert.ok(
  Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.5'),
  'Raycast example must pin @knolo/mcp@0.2.5'
);
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
assert.ok(
  configFlag >= 0 &&
    typeof exampleConfig === 'string' &&
    path.posix.isAbsolute(exampleConfig),
  'Raycast --config path must be absolute'
);

const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const imagePath = path.join(demoDir, 'demo.v5');
const policyPath = path.join(demoDir, 'policy.json');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

function runCli(args) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
}

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-raycast-smoke-'));
try {
  // 1. Fail-closed check: missing config file
  const missing = spawnSync(
    process.execPath,
    [mcpBin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');

  // 2. Fail-closed check: mismatched sha256 pin
  const badPinConfigPath = path.join(tmpRoot, 'bad-pin-mcp.json');
  await writeFile(
    badPinConfigPath,
    `${JSON.stringify(
      {
        agentId: 'raycast',
        auditDir: path.join(tmpRoot, 'bad-audit'),
        mounts: [
          {
            id: 'glama-demo',
            path: imagePath,
            sha256: '0'.repeat(64),
            stateRoot: pins.stateRoot,
            policyPath,
            agents: ['raycast'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );
  const badPin = spawnSync(
    process.execPath,
    [mcpBin, '--config', badPinConfigPath],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(badPin.status, 0, 'mismatched sha256 pin must fail closed');

  // 3. Drive local workspace @knolo/mcp over stdio
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        agentId: 'raycast',
        auditDir,
        mounts: [
          {
            id: 'glama-demo',
            path: imagePath,
            sha256: pins.sha256,
            stateRoot: pins.stateRoot,
            policyPath,
            agents: ['raycast'],
            principal: 'mcp:reader',
          },
        ],
      },
      null,
      2
    )}\n`
  );

  const child = spawn(process.execPath, [mcpBin, '--config', configPath], {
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

  let receiptId = null;
  let toolNames = [];
  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'raycast-smoke', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await waitForId(2);
    toolNames = (listResp.result?.tools ?? []).map((t) => t.name).sort();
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

    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
    });
    const verifyResp = await waitForId(4);
    assert.ok(!verifyResp.error, 'knolo_verify should succeed');

    send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { imageId: 'glama-demo', query: 'policy', limit: 3 },
      },
    });
    const searchResp = await waitForId(5);
    assert.ok(!searchResp.error, 'knolo_search should succeed');
    const searchText = (searchResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    const receiptMatch = searchText.match(/qr_[a-f0-9]{24}/);
    assert.ok(receiptMatch, 'knolo_search must return a qr_ receipt id');
    receiptId = receiptMatch[0];

    const objectMatch = searchText.match(/sha256-[a-f0-9]{64}/);
    assert.ok(objectMatch, 'knolo_search must return an object id');

    send({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'knolo_get',
        arguments: {
          imageId: 'glama-demo',
          objectId: objectMatch[0],
          start: 0,
          end: 120,
        },
      },
    });
    const getResp = await waitForId(6);
    assert.ok(!getResp.error, 'knolo_get should succeed');
  } finally {
    child.stdin.end();
    child.kill();
  }

  // 4. Export, verify, and cite the live MCP receipt via @knolo/cli
  const auditFiles = (await readdir(auditDir)).filter((name) =>
    /^qr_[a-f0-9]{24}\.json$/.test(name)
  );
  assert.ok(
    auditFiles.includes(`${receiptId}.json`),
    'auditDir must contain the live qr_ receipt file'
  );

  const bundlePath = path.join(tmpRoot, 'raycast.receipt.json');
  const exported = runCli([
    'receipt',
    'export',
    receiptId,
    '--audit-dir',
    auditDir,
    '--policy',
    policyPath,
    '--redact',
    '--out',
    bundlePath,
  ]);
  assert.equal(exported.status, 0, exported.stderr);

  const verified = runCli([
    'receipt',
    'verify',
    bundlePath,
    '--pack',
    imagePath,
  ]);
  assert.equal(verified.status, 0, verified.stderr);
  const verifyJson = JSON.parse(verified.stdout);
  assert.equal(verifyJson.ok, true);
  assert.equal(verifyJson.redactedCaller, true);

  const cited = runCli(['receipt', 'cite', bundlePath, '--pack', imagePath]);
  assert.equal(cited.status, 0, cited.stderr);
  const citeJson = JSON.parse(cited.stdout);
  assert.equal(citeJson.version, 'knolo-verified-answer-v1');
  assert.equal(citeJson.pack.byteSha256, pins.sha256);

  console.log(
    JSON.stringify(
      {
        ok: true,
        host: 'raycast',
        tools: toolNames,
        receiptId,
        bundleSha256: citeJson.bundleSha256,
        receiptVerified: verifyJson.ok,
        missingConfigFailedClosed: true,
        badPinFailedClosed: true,
      },
      null,
      2
    )
  );
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
