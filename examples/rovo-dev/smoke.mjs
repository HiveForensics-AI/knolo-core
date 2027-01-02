// Offline smoke test for examples/rovo-dev/mcp.json.
// Validates the Atlassian Rovo Dev CLI MCP config shape, runs the workspace
// @knolo/mcp stdio server against the pinned examples/glama image, checks
// initialize, tools/list, knolo_status, knolo_verify, knolo_search + receipt
// creation, and knolo_get, and confirms missing or bad-pin configs fail closed.
// Usage: node examples/rovo-dev/smoke.mjs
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
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

test('rovo-dev mcp.json example mounts the pinned demo image over stdio', async () => {
  const example = JSON.parse(
    await readFile(path.join(here, 'mcp.json'), 'utf8')
  );
  const server = example?.mcpServers?.knolo;
  assert.ok(server, 'mcp.json must define mcpServers.knolo');
  assert.equal(server.command, 'npx', 'Rovo Dev example must start npx');
  assert.equal(
    server.transport,
    'stdio',
    'Rovo Dev example must use stdio transport'
  );
  assert.equal(
    server.url,
    undefined,
    'Rovo Dev stdio example must not declare a URL or port'
  );
  assert.ok(
    Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.6'),
    'Rovo Dev example must pin @knolo/mcp@0.2.6'
  );
  const configFlag = server.args.indexOf('--config');
  const exampleConfig = server.args[configFlag + 1];
  assert.ok(
    configFlag >= 0 &&
      typeof exampleConfig === 'string' &&
      path.posix.isAbsolute(exampleConfig),
    'Rovo Dev --config path must be absolute'
  );

  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );

  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-rovo-dev-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'rovo-dev',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['rovo-dev'],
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

    // Fail-closed check 2: a wrong SHA-256 pin must exit non-zero before serving.
    const badPinConfigPath = path.join(tmpRoot, 'bad-pin-knolo-mcp.json');
    const badPinConfig = {
      ...config,
      mounts: [
        {
          ...config.mounts[0],
          sha256: '0'.repeat(64),
        },
      ],
    };
    await writeFile(
      badPinConfigPath,
      `${JSON.stringify(badPinConfig, null, 2)}\n`
    );
    const badPin = spawnSync(
      process.execPath,
      [bin, '--config', badPinConfigPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(badPin.status, 0, 'mismatched pin must fail closed');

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
    const waitForId = (id, timeoutMs = 30000) =>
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
          clientInfo: { name: 'rovo-dev-smoke', version: '0.0.0' },
        },
      });
      const initResp = await waitForId(1);
      assert.equal(initResp.result?.serverInfo?.name, 'knolo');

      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listResp = await waitForId(2);
      const toolNames = (listResp.result?.tools ?? [])
        .map((t) => t.name)
        .sort();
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
        params: {
          name: 'knolo_verify',
          arguments: { imageId: 'glama-demo' },
        },
      });
      const verifyResp = await waitForId(4);
      assert.ok(!verifyResp.error, 'knolo_verify should succeed');
      assert.notEqual(
        verifyResp.result?.isError,
        true,
        'knolo_verify must not return tool error'
      );
      const verifyPayload = JSON.parse(
        (verifyResp.result?.content ?? [])
          .map((item) => item.text ?? '')
          .join('')
      );
      const verifiedMount = verifyPayload.results?.find(
        (entry) => entry.imageId === 'glama-demo'
      );
      assert.ok(verifiedMount, 'knolo_verify must include glama-demo');
      assert.equal(verifiedMount.stateRoot, pins.stateRoot);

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
      assert.notEqual(
        searchResp.result?.isError,
        true,
        'knolo_search must not return tool error'
      );
      const searchPayload = JSON.parse(
        (searchResp.result?.content ?? [])
          .map((item) => item.text ?? '')
          .join('')
      );
      const receiptId = searchPayload.receipts?.[0]?.receiptId;
      assert.match(
        receiptId,
        /^qr_[a-f0-9]{24}$/,
        'search must return a qr_ receipt id'
      );
      assert.ok(
        Array.isArray(searchPayload.hits) && searchPayload.hits.length >= 1,
        'search must return at least one hit'
      );
      assert.equal(searchPayload.hits[0].receiptId, receiptId);

      const firstObjectId = searchPayload.hits[0].objectId;
      send({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'knolo_get',
          arguments: {
            imageId: 'glama-demo',
            objectId: firstObjectId,
            stateRoot: pins.stateRoot,
          },
        },
      });
      const getResp = await waitForId(6);
      assert.ok(!getResp.error, 'knolo_get should succeed');
      assert.notEqual(
        getResp.result?.isError,
        true,
        'knolo_get must not return tool error'
      );
      const getPayload = JSON.parse(
        (getResp.result?.content ?? []).map((item) => item.text ?? '').join('')
      );
      assert.equal(getPayload.objectId, firstObjectId);
      assert.equal(getPayload.stateRoot, pins.stateRoot);

      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.ok(
        auditFiles.includes(`${receiptId}.json`),
        'auditDir must contain the returned qr_ receipt file'
      );

      console.log(
        JSON.stringify(
          {
            ok: true,
            tools: toolNames,
            receiptId,
            receiptsWritten: auditFiles.length,
            missingConfigFailedClosed: true,
            badPinFailedClosed: true,
          },
          null,
          2
        )
      );
    } finally {
      child.stdin.end();
      child.kill();
      await new Promise((resolve) => child.once('exit', resolve));
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
