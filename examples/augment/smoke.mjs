// Offline smoke test for examples/augment/settings.json.
// Validates the Augment Code / Auggie CLI MCP config shape, confirms missing
// config and tampered SHA-256 pins fail closed, runs the workspace @knolo/mcp
// stdio server against the pinned examples/glama image, and exercises
// initialize, tools/list, knolo_status, knolo_verify, knolo_search + receipt
// creation, and knolo_get.
// Usage: node examples/augment/smoke.mjs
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

const mcpPkg = JSON.parse(
  await readFile(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
);
const expectedPin = `@knolo/mcp@${mcpPkg.version}`;

const rawSettings = await readFile(path.join(here, 'settings.json'), 'utf8');
assert.equal(rawSettings.includes('http'), false, 'config must be stdio-only');
assert.equal(rawSettings.includes('url'), false, 'config must not use a URL');
const example = JSON.parse(rawSettings);
const server = example?.mcpServers?.knolo;
assert.ok(server, 'settings.json must define mcpServers.knolo');
assert.equal(server.type, 'stdio', 'Augment config must specify type stdio');
assert.equal(server.command, 'npx', 'Augment example must start npx');
assert.ok(
  Array.isArray(server.args) && server.args.includes(expectedPin),
  `Augment example must pin ${expectedPin}`
);
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
assert.ok(
  configFlag >= 0 &&
    typeof exampleConfig === 'string' &&
    path.posix.isAbsolute(exampleConfig),
  'Augment --config path must be absolute'
);

const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-augment-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const config = {
    agentId: 'augment',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(demoDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demoDir, 'policy.json'),
        agents: ['augment'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  // Fail-closed check 1: a missing config must exit non-zero before serving.
  const missing = spawnSync(
    process.execPath,
    [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(missing.status, 0, 'missing config must fail closed');

  // Fail-closed check 2: a tampered SHA-256 pin must exit non-zero before serving.
  const badSha = `${pins.sha256.startsWith('0') ? '1' : '0'}${pins.sha256.slice(1)}`;
  const tamperedConfigPath = path.join(tmpRoot, 'tampered-knolo-mcp.json');
  await writeFile(
    tamperedConfigPath,
    `${JSON.stringify(
      {
        ...config,
        mounts: [{ ...config.mounts[0], sha256: badSha }],
      },
      null,
      2
    )}\n`
  );
  const tampered = spawnSync(
    process.execPath,
    [bin, '--config', tamperedConfigPath],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.notEqual(tampered.status, 0, 'tampered SHA-256 pin must fail closed');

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

  const parseToolBody = (resp) => {
    assert.ok(!resp.error, `MCP protocol error: ${JSON.stringify(resp.error)}`);
    assert.notEqual(
      resp.result?.isError,
      true,
      `Tool returned error: ${JSON.stringify(resp.result)}`
    );
    if (resp.result?.structuredContent !== undefined) {
      return resp.result.structuredContent;
    }
    const text = (resp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    return JSON.parse(text);
  };

  try {
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'augment-smoke', version: '0.0.0' },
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
    const statusBody = parseToolBody(await waitForId(3));
    assert.equal(statusBody.mounts.length, 1);
    assert.equal(statusBody.mounts[0].stateRoot, pins.stateRoot);

    send({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
    });
    const verifyBody = parseToolBody(await waitForId(4));
    assert.equal(verifyBody.results[0].valid, true);
    assert.equal(verifyBody.results[0].byteSha256, pins.sha256);

    send({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'knolo_search',
        arguments: { imageIds: ['glama-demo'], query: 'refunds', limit: 3 },
      },
    });
    const searchBody = parseToolBody(await waitForId(5));
    assert.ok(searchBody.hits.length >= 1, 'search must return at least 1 hit');
    assert.match(
      searchBody.receipts?.[0]?.receiptId ?? '',
      /^qr_[a-f0-9]{24}$/,
      'search must return a qr_ receipt'
    );

    const topHit = searchBody.hits[0];
    send({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'knolo_get',
        arguments: {
          imageId: topHit.imageId,
          objectId: topHit.objectId,
          stateRoot: topHit.stateRoot,
        },
      },
    });
    const getBody = parseToolBody(await waitForId(6));
    assert.equal(getBody.objectId, topHit.objectId);
    assert.equal(getBody.stateRoot, pins.stateRoot);
    assert.ok(
      typeof getBody.content === 'string' &&
        getBody.content.includes('30 days'),
      'knolo_get must return the matching refund evidence content'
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
          host: 'augment',
          tools: toolNames,
          verified: true,
          retrievedObjectId: getBody.objectId,
          receiptsWritten: auditFiles.length,
          missingConfigFailedClosed: true,
          tamperedPinFailedClosed: true,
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
