// Offline smoke test for examples/parlant.
// Validates examples/parlant/mcp.json, verifies fail-closed startup on missing
// config and unlisted agentId, drives workspace @knolo/mcp over stdio against
// the pinned examples/glama image (initialize, tools/list, knolo_status,
// knolo_verify, knolo_search, knolo_get, audit receipt verification), and
// exercises examples/parlant/tool_bridge.py when Python 3 is available.
// Usage: node examples/parlant/smoke.mjs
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

function findPython() {
  for (const candidate of ['python3', 'python']) {
    const res = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (res.status === 0) return candidate;
  }
  return null;
}

test('parlant mcp.json and stdio bridge mount the pinned demo image offline', async () => {
  const example = JSON.parse(
    await readFile(path.join(here, 'mcp.json'), 'utf8')
  );
  const server = example?.mcpServers?.knolo;
  assert.ok(server, 'mcp.json must define mcpServers.knolo');
  assert.equal(server.command, 'npx', 'Parlant example must launch npx');
  assert.ok(
    Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.6'),
    'Parlant example must pin @knolo/mcp@0.2.6'
  );
  const configFlag = server.args.indexOf('--config');
  const exampleConfig = server.args[configFlag + 1];
  assert.ok(
    configFlag >= 0 &&
      typeof exampleConfig === 'string' &&
      path.posix.isAbsolute(exampleConfig),
    'Parlant --config path must be absolute'
  );

  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );

  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-parlant-smoke-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'parlant',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['parlant'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    // Fail-closed check 1: missing config path exits non-zero.
    const missing = spawnSync(
      process.execPath,
      [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must fail closed');

    // Fail-closed check 2: agentId not listed in any mount's agents array exits non-zero.
    const unauthorizedConfigPath = path.join(
      tmpRoot,
      'unauthorized-knolo-mcp.json'
    );
    await writeFile(
      unauthorizedConfigPath,
      `${JSON.stringify({ ...config, agentId: 'unlisted-agent' }, null, 2)}\n`
    );
    const unlisted = spawnSync(
      process.execPath,
      [bin, '--config', unauthorizedConfigPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(unlisted.status, 0, 'unlisted agentId must fail closed');

    // Drive workspace @knolo/mcp over stdio.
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
          clientInfo: { name: 'parlant-smoke', version: '0.1.0' },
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
          arguments: {
            imageIds: ['glama-demo'],
            query: 'enterprise refunds',
            limit: 3,
          },
        },
      });
      const searchResp = await waitForId(5);
      assert.ok(!searchResp.error && !searchResp.result?.isError);
      const searchText =
        searchResp.result?.content?.find((p) => p.type === 'text')?.text ?? '';
      const searchPayload =
        searchResp.result?.structuredContent ?? JSON.parse(searchText);
      const receiptId =
        searchPayload.receipts?.[0]?.receiptId ??
        searchPayload.hits?.[0]?.receiptId;
      assert.match(receiptId ?? '', /^qr_[a-f0-9]{24}$/);

      const firstHit = searchPayload.hits?.[0];
      assert.ok(firstHit?.objectId, 'search must return at least one hit');
      send({
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'knolo_get',
          arguments: {
            imageId: 'glama-demo',
            objectId: firstHit.objectId,
            stateRoot: pins.stateRoot,
          },
        },
      });
      const getResp = await waitForId(6);
      assert.ok(!getResp.error && !getResp.result?.isError);

      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.ok(auditFiles.length >= 1, 'auditDir must contain a qr_ receipt');

      const receiptRecord = JSON.parse(
        await readFile(path.join(auditDir, `${receiptId}.json`), 'utf8')
      );
      assert.equal(receiptRecord.byteSha256, pins.sha256);
      assert.equal(receiptRecord.stateRoot, pins.stateRoot);

      // Exercise the Python stdio bridge end-to-end when Python 3 is installed.
      const pythonBin = findPython();
      let pythonBridgeVerified = false;
      if (pythonBin) {
        const pyRes = spawnSync(
          pythonBin,
          [
            path.join(here, 'tool_bridge.py'),
            '--config',
            configPath,
            '--command',
            process.execPath,
            '--args',
            JSON.stringify([bin]),
            '--query',
            'enterprise refunds',
          ],
          { cwd: repoRoot, encoding: 'utf8' }
        );
        assert.equal(pyRes.status, 0, pyRes.stderr || pyRes.stdout);
        const pyPayload = JSON.parse(pyRes.stdout);
        assert.equal(pyPayload.ok, true);
        assert.match(pyPayload.receiptId ?? '', /^qr_[a-f0-9]{24}$/);
        assert.ok(pyPayload.fetchedObjectId);
        pythonBridgeVerified = true;
      }

      console.log(
        JSON.stringify(
          {
            ok: true,
            host: 'parlant',
            tools: toolNames,
            receiptsWritten: auditFiles.length,
            missingConfigFailedClosed: true,
            unlistedAgentFailedClosed: true,
            pythonBridgeVerified,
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
});
