// Offline smoke test for examples/ragflow.
// Validates mcp.json and ragflow-mcp-server.json, verifies fail-closed startup
// on a missing config, drives workspace @knolo/mcp over stdio against the
// pinned examples/glama image (initialize, tools/list, knolo_status,
// knolo_verify, knolo_search, knolo_get), and verifies portable receipt
// export (--redact), verify, cite, and 1-byte tamper rejection via @knolo/cli.
// Usage: node examples/ragflow/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  copyFile,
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

// 1. Validate committed RAGFlow config files.
const mcpConfig = JSON.parse(
  await readFile(path.join(here, 'mcp.json'), 'utf8')
);
const serverEntry = mcpConfig?.mcpServers?.knolo;
assert.ok(serverEntry, 'mcp.json must define mcpServers.knolo');
assert.equal(serverEntry.command, 'npx', 'mcp.json must launch npx');
assert.ok(
  Array.isArray(serverEntry.args) &&
    serverEntry.args.includes('@knolo/mcp@0.2.5'),
  'mcp.json must pin @knolo/mcp@0.2.5'
);
const configFlagIdx = serverEntry.args.indexOf('--config');
const exampleConfigPath = serverEntry.args[configFlagIdx + 1];
assert.ok(
  configFlagIdx >= 0 &&
    typeof exampleConfigPath === 'string' &&
    path.posix.isAbsolute(exampleConfigPath),
  'mcp.json --config path must be absolute'
);

const ragflowServer = JSON.parse(
  await readFile(path.join(here, 'ragflow-mcp-server.json'), 'utf8')
);
assert.equal(ragflowServer.name, 'knolo');
assert.equal(ragflowServer.server_type, 'streamable-http');
const parsedUrl = new URL(ragflowServer.url);
assert.equal(
  parsedUrl.hostname,
  '127.0.0.1',
  'ragflow-mcp-server.json must default to loopback'
);
assert.ok(
  typeof ragflowServer.headers?.Authorization === 'string' &&
    ragflowServer.headers.Authorization.startsWith('Bearer '),
  'ragflow-mcp-server.json must include a Bearer Authorization header placeholder'
);

const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);
const imagePath = path.join(demoDir, 'demo.v5');
const policyPath = path.join(demoDir, 'policy.json');

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-ragflow-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const runtimeConfig = {
    agentId: 'ragflow',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: imagePath,
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath,
        agents: ['ragflow'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, `${JSON.stringify(runtimeConfig, null, 2)}\n`);

  // 2. Fail-closed check: missing config exits non-zero before serving.
  const missing = spawnSync(
    process.execPath,
    [mcpBin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');

  // 3. Drive workspace @knolo/mcp over stdio.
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

  let toolNames = [];
  let receiptId = '';
  let firstObjectId = '';

  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'ragflow-smoke', version: '0.0.0' },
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
    assert.ok(!statusResp.error && !statusResp.result?.isError);

    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
    });
    const verifyResp = await waitForId(4);
    assert.ok(!verifyResp.error && !verifyResp.result?.isError);

    send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { imageIds: ['glama-demo'], query: 'refunds', limit: 3 },
      },
    });
    const searchResp = await waitForId(5);
    assert.ok(!searchResp.error && !searchResp.result?.isError);
    const searchText = (searchResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    const searchPayload =
      searchResp.result?.structuredContent ?? JSON.parse(searchText || '{}');
    const receiptMatch = searchText.match(/qr_[a-f0-9]{24}/);
    receiptId =
      searchPayload.receipt?.receiptId ??
      searchPayload.receiptId ??
      (receiptMatch ? receiptMatch[0] : '');
    assert.match(
      receiptId,
      /^qr_[a-f0-9]{24}$/,
      'must return a qr_ receipt id'
    );
    assert.ok(
      Array.isArray(searchPayload.hits) && searchPayload.hits.length >= 1,
      'knolo_search must return at least one hit'
    );
    const firstHit = searchPayload.hits[0];
    firstObjectId = firstHit.objectId;
    assert.ok(firstObjectId, 'hit must carry an objectId');
    assert.equal(
      firstHit.stateRoot,
      pins.stateRoot,
      'hit stateRoot must match pin'
    );

    send({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'knolo_get',
        arguments: {
          imageId: 'glama-demo',
          objectId: firstObjectId,
          stateRoot: firstHit.stateRoot,
        },
      },
    });
    const getResp = await waitForId(6);
    assert.ok(!getResp.error && !getResp.result?.isError);
  } finally {
    child.stdin.end();
    child.kill();
  }

  const auditFiles = (await readdir(auditDir)).filter((name) =>
    /^qr_[a-f0-9]{24}\.json$/.test(name)
  );
  assert.ok(auditFiles.includes(`${receiptId}.json`));

  // 4. Portable receipt export (--redact), verify, cite, and tamper rejection.
  const bundlePath = path.join(tmpRoot, 'receipt.bundle.json');
  const exportRes = spawnSync(
    process.execPath,
    [
      cliBin,
      'receipt',
      'export',
      receiptId,
      '--config',
      configPath,
      '--redact',
      '--out',
      bundlePath,
    ],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(
    exportRes.status,
    0,
    `receipt export failed: ${exportRes.stderr}`
  );

  const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
  assert.equal(bundle.version, 'knolo-receipt-bundle-v1');
  assert.equal(bundle.redacted?.caller, true);

  const verifyCli = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'verify', bundlePath, '--pack', imagePath],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(
    verifyCli.status,
    0,
    `receipt verify failed: ${verifyCli.stderr}`
  );

  const citePath = path.join(tmpRoot, 'verified-answer.json');
  const citeCli = spawnSync(
    process.execPath,
    [
      cliBin,
      'receipt',
      'cite',
      bundlePath,
      '--pack',
      imagePath,
      '--out',
      citePath,
    ],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(citeCli.status, 0, `receipt cite failed: ${citeCli.stderr}`);
  const cited = JSON.parse(await readFile(citePath, 'utf8'));
  assert.equal(cited.version, 'knolo-verified-answer-v1');
  assert.equal(cited.pack?.stateRoot, pins.stateRoot);

  // 5. Tamper test: 1-byte flip in image copy must fail closed.
  const tamperedImage = path.join(tmpRoot, 'tampered.v5');
  await copyFile(imagePath, tamperedImage);
  const raw = await readFile(tamperedImage);
  raw[raw.length - 1] ^= 0x01;
  await writeFile(tamperedImage, raw);

  const tamperVerify = spawnSync(
    process.execPath,
    [cliBin, 'receipt', 'verify', bundlePath, '--pack', tamperedImage],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(
    tamperVerify.status,
    0,
    'tampered image must fail receipt verify'
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        host: 'ragflow',
        tools: toolNames,
        receiptId,
        firstObjectId,
        receiptExportRedacted: true,
        receiptVerified: true,
        verifiedAnswerVersion: cited.version,
        tamperedImageRejected: true,
        missingConfigFailedClosed: true,
      },
      null,
      2
    )
  );
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
