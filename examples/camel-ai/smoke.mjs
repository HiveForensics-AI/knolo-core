// Offline smoke test for examples/camel-ai/mcp_servers.json.
// Validates the CAMEL-AI MCPToolkit config shape, verifies missing/relative
// --config paths fail closed, drives the workspace @knolo/mcp stdio server
// against the pinned examples/glama image, checks initialize, tools/list,
// knolo_status, knolo_verify, knolo_search + receipt creation, and replays
// `knolo receipt export --redact` + `knolo receipt verify --pack`.
// Does NOT install camel-ai, call npx, call a model, or access the network.
// Usage: node --test examples/camel-ai/smoke.mjs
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
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');

test('camel-ai MCP config validates, fails closed, queries via stdio MCP, and replays redacted receipt', async () => {
  const example = JSON.parse(
    await readFile(path.join(here, 'mcp_servers.json'), 'utf8')
  );
  const server = example?.mcpServers?.knolo;
  assert.ok(server, 'mcp_servers.json must define mcpServers.knolo');
  assert.equal(server.command, 'npx', 'CAMEL-AI example must start npx');
  assert.ok(
    Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.5'),
    'CAMEL-AI example must pin @knolo/mcp@0.2.5'
  );
  const configFlag = server.args.indexOf('--config');
  const exampleConfig = server.args[configFlag + 1];
  assert.ok(
    configFlag >= 0 &&
      typeof exampleConfig === 'string' &&
      (path.posix.isAbsolute(exampleConfig) || path.win32.isAbsolute(exampleConfig)),
    'CAMEL-AI --config path must be absolute'
  );

  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );
  const demoPack = path.join(demoDir, 'demo.v5');
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-camel-ai-smoke-'));
  try {
    // Fail-closed checks: missing and relative --config paths must exit non-zero (not null/signal).
    const missing = spawnSync(
      process.execPath,
      [mcpBin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.ok(
      typeof missing.status === 'number' && missing.status !== 0,
      `missing --config must exit with non-zero status, got ${String(missing.status)}`
    );

    const relative = spawnSync(
      process.execPath,
      [mcpBin, '--config', 'relative/knolo-mcp.json'],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.ok(
      typeof relative.status === 'number' && relative.status !== 0,
      `relative --config must exit with non-zero status, got ${String(relative.status)}`
    );
    assert.match(
      `${relative.stderr}\n${relative.stdout}`,
      /absolute path/i,
      'relative --config error should state absolute path requirement'
    );

    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    await writeFile(
      configPath,
      `${JSON.stringify(
        {
          agentId: 'camel-ai',
          auditDir,
          mounts: [
            {
              id: 'glama-demo',
              path: demoPack,
              sha256: pins.sha256,
              stateRoot: pins.stateRoot,
              policyPath: path.join(demoDir, 'policy.json'),
              agents: ['camel-ai'],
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

    let receiptId = '';
    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'camel-ai-smoke', version: '1.0.0' },
        },
      });
      const initResp = await waitForId(1);
      assert.equal(initResp.result?.serverInfo?.name, 'knolo');

      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      const listResp = await waitForId(2);
      const toolNames = (listResp.result?.tools ?? []).map((t) => t.name).sort();
      for (const name of ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify']) {
        assert.ok(toolNames.includes(name), `missing core tool ${name}`);
      }
      for (const karTool of ['knolo_kar_evaluate', 'knolo_kar_verify', 'knolo_cortex_verify']) {
        assert.ok(!toolNames.includes(karTool), `unexpected KAR tool ${karTool}`);
      }

      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'knolo_status', arguments: {} },
      });
      const statusResp = await waitForId(3);
      assert.ok(!statusResp.error && !statusResp.result?.isError, 'knolo_status should succeed');

      send({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'knolo_verify', arguments: { imageId: 'glama-demo' } },
      });
      const verifyResp = await waitForId(4);
      assert.ok(!verifyResp.error && !verifyResp.result?.isError, 'knolo_verify should succeed');

      send({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: { imageId: 'glama-demo', query: 'enterprise refunds', limit: 3 },
        },
      });
      const searchResp = await waitForId(5);
      assert.ok(!searchResp.error && !searchResp.result?.isError, 'knolo_search should succeed');
      const searchText = (searchResp.result?.content ?? [])
        .map((item) => item.text ?? '')
        .join('\n');
      const searchPayload = searchResp.result?.structuredContent ?? JSON.parse(searchText);
      const hits = searchPayload?.hits ?? [];
      assert.ok(
        Array.isArray(hits) && hits.length >= 1,
        `expected at least 1 hit for query 'enterprise refunds', got ${JSON.stringify(searchPayload)}`
      );
      assert.match(searchText, /30 days/i, 'expected refunds excerpt in search hits');
      const match = searchText.match(/qr_[a-f0-9]{24}/);
      assert.ok(match, 'search must return a qr_ receipt id');
      receiptId = match[0];

      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.ok(auditFiles.includes(`${receiptId}.json`), 'auditDir must contain the returned qr_ receipt file');
    } finally {
      child.stdin.end();
      child.kill();
    }

    // Export redacted receipt and replay-verify against the pinned image.
    const exportedPath = path.join(tmpRoot, 'camel-ai.receipt.json');
    const expRes = spawnSync(
      process.execPath,
      [cliBin, 'receipt', 'export', receiptId, '--config', configPath, '--redact', '--out', exportedPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.equal(expRes.status, 0, expRes.stderr || expRes.stdout);

    const verRes = spawnSync(
      process.execPath,
      [cliBin, 'receipt', 'verify', exportedPath, '--pack', demoPack],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.equal(verRes.status, 0, verRes.stderr || verRes.stdout);
    const verReport = JSON.parse(verRes.stdout);
    assert.equal(verReport.ok, true);
    assert.equal(verReport.redactedCaller, true);
    assert.equal(verReport.byteSha256, pins.sha256);
    assert.equal(verReport.stateRoot, pins.stateRoot);
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
