// Offline smoke test for examples/claude-desktop/claude_desktop_config.json.
// Validates the Claude Desktop MCP config shape, confirms missing configs and
// tampered sha256 pins fail closed, drives initialize, tools/list, knolo_status,
// knolo_search, knolo_verify, and knolo_get over stdio against the pinned
// examples/glama image, and verifies the exported redacted receipt bundle with
// @knolo/cli (`receipt export`, `receipt verify`, `receipt cite`).
// Usage: node examples/claude-desktop/smoke.mjs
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
  await readFile(path.join(here, 'claude_desktop_config.json'), 'utf8')
);
const server = example?.mcpServers?.knolo;
assert.ok(server, 'claude_desktop_config.json must define mcpServers.knolo');
assert.equal(server.command, 'npx', 'Claude Desktop example must start npx');
assert.ok(
  Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.4'),
  'Claude Desktop example must pin @knolo/mcp@0.2.4'
);
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
assert.ok(
  configFlag >= 0 &&
    typeof exampleConfig === 'string' &&
    path.posix.isAbsolute(exampleConfig),
  'Claude Desktop --config path must be absolute'
);

const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const demoImagePath = path.join(demoDir, 'demo.v5');
const demoPolicyPath = path.join(demoDir, 'policy.json');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

const tmpRoot = await mkdtemp(
  path.join(os.tmpdir(), 'knolo-claude-desktop-smoke-')
);
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const config = {
    agentId: 'claude-desktop',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: demoImagePath,
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: demoPolicyPath,
        agents: ['claude-desktop'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  // Fail-closed check 1: a missing config must exit non-zero before serving.
  const missing = spawnSync(
    process.execPath,
    [mcpBin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');
  assert.equal(
    (missing.stdout ?? '').trim(),
    '',
    'failed startup must not write non-JSON-RPC bytes to stdout'
  );

  // Fail-closed check 2: a mismatched sha256 pin must exit non-zero before serving.
  const badPinPath = path.join(tmpRoot, 'bad-pin-knolo-mcp.json');
  const badConfig = structuredClone(config);
  badConfig.mounts[0].sha256 = '0'.repeat(64);
  await writeFile(badPinPath, `${JSON.stringify(badConfig, null, 2)}\n`);
  const badPin = spawnSync(process.execPath, [mcpBin, '--config', badPinPath], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.notEqual(badPin.status, 0, 'mismatched sha256 pin must fail closed');

  // Drive the local workspace MCP server over stdio.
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
      if (trimmed.length > 0) {
        messages.push(JSON.parse(trimmed));
      }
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
  let objectId = null;
  let toolNames = [];

  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'claude-desktop-smoke', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await waitForId(2);
    toolNames = (listResp.result?.tools ?? []).map((t) => t.name).sort();
    assert.deepEqual(toolNames, [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]);

    send({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'knolo_status', arguments: {} },
    });
    const statusResp = await waitForId(3);
    assert.ok(!statusResp.error, 'knolo_status should succeed');
    assert.ok(!statusResp.result?.isError, 'knolo_status must not error');

    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { imageIds: ['glama-demo'], query: 'refunds', limit: 3 },
      },
    });
    const searchResp = await waitForId(4);
    assert.ok(!searchResp.error, 'knolo_search should succeed');
    assert.ok(!searchResp.result?.isError, 'knolo_search must not error');
    const searchText = (searchResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    const searchPayload = JSON.parse(searchText);
    const receipts = searchPayload.receipts ?? [];
    assert.ok(receipts.length >= 1, 'search must return at least one receipt');
    receiptId = receipts[0].receiptId;
    assert.match(
      receiptId ?? '',
      /^qr_[a-f0-9]{24}$/,
      'search must return a qr_ receipt id'
    );
    assert.ok(
      Array.isArray(searchPayload.hits) && searchPayload.hits.length > 0,
      'search must return at least one hit'
    );
    objectId = searchPayload.hits[0].objectId;
    assert.ok(objectId, 'first hit must include objectId');

    // Verify mounted image bytes and V5 roots over MCP stdio.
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
    assert.ok(!verifyResp.result?.isError, 'knolo_verify must not error');
    const verifyPayload = JSON.parse(
      (verifyResp.result?.content ?? []).map((item) => item.text ?? '').join('')
    );
    assert.equal(verifyPayload.results?.length, 1);
    assert.equal(verifyPayload.results[0].imageId, 'glama-demo');
    assert.equal(verifyPayload.results[0].valid, true);
    assert.equal(verifyPayload.results[0].byteSha256, pins.sha256);
    assert.equal(verifyPayload.results[0].stateRoot, pins.stateRoot);

    // Fetch exact object slice at the pinned stateRoot over MCP stdio.
    send({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'knolo_get',
        arguments: {
          imageId: 'glama-demo',
          objectId,
          stateRoot: pins.stateRoot,
        },
      },
    });
    const getResp = await waitForId(6);
    assert.ok(!getResp.error, 'knolo_get should succeed');
    assert.ok(!getResp.result?.isError, 'knolo_get must not error');
    const getPayload = JSON.parse(
      (getResp.result?.content ?? []).map((item) => item.text ?? '').join('')
    );
    assert.equal(getPayload.objectId, objectId);
    assert.equal(getPayload.stateRoot, pins.stateRoot);
    assert.match(
      getPayload.content ?? '',
      /30 days/,
      'knolo_get must return the matching chunk text'
    );
  } finally {
    child.stdin.end();
    child.kill();
  }

  const auditFiles = (await readdir(auditDir)).filter((name) =>
    /^qr_[a-f0-9]{24}\.json$/.test(name)
  );
  assert.ok(
    auditFiles.includes(`${receiptId}.json`),
    'auditDir must contain the generated qr_ receipt file'
  );

  // Portable receipt verification through @knolo/cli.
  const bundlePath = path.join(tmpRoot, 'claude-desktop.receipt.json');
  const exp = spawnSync(
    process.execPath,
    [
      cliBin,
      'receipt',
      'export',
      receiptId,
      '--audit-dir',
      auditDir,
      '--policy',
      demoPolicyPath,
      '--redact',
      '--out',
      bundlePath,
    ],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(exp.status, 0, exp.stderr);

  const ver = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'verify', bundlePath, '--pack', demoImagePath],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(ver.status, 0, ver.stderr);
  const verReport = JSON.parse(ver.stdout);
  assert.equal(verReport.ok, true);
  assert.equal(verReport.redactedCaller, true);

  const cit = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'cite', bundlePath, '--pack', demoImagePath],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(cit.status, 0, cit.stderr);
  const citReport = JSON.parse(cit.stdout);
  assert.equal(citReport.version, 'knolo-verified-answer-v1');
  assert.equal(citReport.pack.byteSha256, pins.sha256);

  console.log(
    JSON.stringify(
      {
        ok: true,
        host: 'claude-desktop',
        tools: toolNames,
        receiptId,
        objectId,
        receiptVerified: verReport.ok,
        bundleSha256: citReport.bundleSha256,
        missingConfigFailedClosed: true,
        tamperedPinFailedClosed: true,
      },
      null,
      2
    )
  );
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
