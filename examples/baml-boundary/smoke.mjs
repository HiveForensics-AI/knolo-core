// Offline smoke test for examples/baml-boundary.
// Validates the BAML (BoundaryML) MCP configuration and adapter artifacts, launches
// the workspace @knolo/mcp stdio server against the pinned examples/glama image,
// exercises initialize, tools/list, knolo_status, knolo_search, and knolo_verify,
// confirms a qr_ audit receipt matching the image pin is written to auditDir,
// and confirms a missing config fails closed.
// Usage: node examples/baml-boundary/smoke.mjs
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

test('baml-boundary mcp_config.json example mounts the pinned demo image over stdio', async () => {
  const configSample = JSON.parse(
    await readFile(path.join(here, 'mcp_config.json'), 'utf8')
  );
  const server = configSample?.mcpServers?.knolo;
  assert.ok(server, 'mcp_config.json must define mcpServers.knolo');
  assert.equal(
    server.command,
    'npx',
    'BAML (BoundaryML) config must start npx'
  );
  assert.ok(
    Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.6'),
    'BAML (BoundaryML) config must pin @knolo/mcp@0.2.6'
  );
  const configFlag = server.args.indexOf('--config');
  const exampleConfig = server.args[configFlag + 1];
  assert.ok(
    configFlag >= 0 &&
      typeof exampleConfig === 'string' &&
      path.posix.isAbsolute(exampleConfig),
    'BAML (BoundaryML) --config path must be absolute'
  );
  const bamlSource = await readFile(
    path.join(here, 'knolo_evidence.baml'),
    'utf8'
  );
  assert.ok(
    bamlSource.includes('function SynthesizeKnoloEvidence'),
    'knolo_evidence.baml must define SynthesizeKnoloEvidence'
  );
  const adapter = await import(
    new URL('./knolo-baml-adapter.mjs', import.meta.url)
  );
  const sampleChunk = adapter.buildBamlEvidencePayload(
    'glama-demo',
    'receipt qr_0123456789abcdef01234567 ok'
  );
  assert.equal(sampleChunk[0].receiptId, 'qr_0123456789abcdef01234567');
  assert.deepEqual(adapter.resolvePinnedMcpArgs('/absolute/knolo-mcp.json'), [
    '-y',
    '@knolo/mcp@0.2.6',
    '--config',
    '/absolute/knolo-mcp.json',
  ]);

  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );

  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-baml-boundary-smoke-')
  );
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'baml-boundary',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['baml-boundary'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    // Fail-closed check: a missing config path must exit non-zero before serving.
    const missing = spawnSync(
      process.execPath,
      [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must fail closed');

    // Drive the local workspace @knolo/mcp server over stdio JSON-RPC.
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
          clientInfo: { name: 'baml-boundary-smoke', version: '0.1.0' },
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
        assert.ok(toolNames.includes(name), `missing required tool ${name}`);
      }

      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'knolo_status', arguments: {} },
      });
      const statusResp = await waitForId(3);
      assert.ok(!statusResp.error, 'knolo_status must succeed');
      assert.ok(
        !statusResp.result?.isError,
        'knolo_status result must not be error'
      );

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
      assert.ok(!verifyResp.error, 'knolo_verify must succeed');
      assert.ok(
        !verifyResp.result?.isError,
        'knolo_verify result must not be error'
      );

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
      assert.ok(!searchResp.error, 'knolo_search must succeed');
      assert.ok(
        !searchResp.result?.isError,
        'knolo_search result must not be error'
      );
      const searchText = (searchResp.result?.content ?? [])
        .map((item) => item.text ?? '')
        .join('\n');
      const match = searchText.match(/qr_[a-f0-9]{24}/);
      assert.ok(match, 'search must return a qr_ receipt id');

      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.ok(
        auditFiles.length >= 1,
        'auditDir must contain at least one qr_ receipt file'
      );
      const receipt = JSON.parse(
        await readFile(path.join(auditDir, auditFiles[0]), 'utf8')
      );
      assert.equal(
        receipt.byteSha256,
        pins.sha256,
        'receipt byteSha256 must match pin'
      );
      assert.equal(
        receipt.stateRoot,
        pins.stateRoot,
        'receipt stateRoot must match pin'
      );

      console.log(
        JSON.stringify(
          {
            ok: true,
            host: 'baml-boundary',
            tools: toolNames,
            receiptId: match[0],
            receiptsWritten: auditFiles.length,
            pinMatched: true,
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
});
