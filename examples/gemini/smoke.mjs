// Offline smoke test for examples/gemini (Gemini CLI extension manifest).
// Validates both manifest copies (examples/gemini/gemini-extension.json and the
// repository-root gallery copy), then runs the workspace @knolo/mcp stdio server
// the way the manifest starts it: no --config argument, KNOLO_MCP_CONFIG env var,
// against the pinned examples/glama image. Checks initialize, tools/list,
// knolo_status, knolo_search + receipt creation, and confirms a missing config
// fails closed.
// Usage: node examples/gemini/smoke.mjs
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

const published = '@knolo/mcp@0.2.6';

test('both gemini extension manifests are identical and start the published server', async () => {
  const exampleManifest = await readFile(
    path.join(here, 'gemini-extension.json'),
    'utf8'
  );
  const galleryManifest = await readFile(
    path.join(repoRoot, 'gemini-extension.json'),
    'utf8'
  );
  assert.equal(
    exampleManifest,
    galleryManifest,
    'the gallery copy must match examples/gemini/gemini-extension.json byte for byte'
  );

  const manifest = JSON.parse(exampleManifest);
  assert.equal(manifest.name, 'knolo');
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);

  // The manifest relies on the KNOLO_MCP_CONFIG setting instead of --config.
  const settings = manifest.settings ?? [];
  const configSetting = settings.find(
    (setting) => setting.envVar === 'KNOLO_MCP_CONFIG'
  );
  assert.ok(
    configSetting,
    'manifest must declare the KNOLO_MCP_CONFIG setting'
  );
  assert.match(
    configSetting.description,
    /absolute path/i,
    'the setting description must say the path is absolute'
  );

  const server = manifest.mcpServers?.knolo;
  assert.ok(server, 'manifest must define mcpServers.knolo');
  assert.equal(server.command, 'npx', 'the manifest must start npx');
  assert.deepEqual(
    server.args,
    ['-y', published],
    'the manifest must pin the published @knolo/mcp release without --config'
  );
  assert.equal(
    server.args.includes('--config'),
    false,
    'an explicit --config argument would override the KNOLO_MCP_CONFIG setting'
  );
});

test('gemini manifest starts the workspace server from KNOLO_MCP_CONFIG', async () => {
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );

  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-gemini-smoke-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'gemini-cli',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['gemini-cli'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    // Fail-closed check: a missing KNOLO_MCP_CONFIG must exit non-zero.
    const missing = spawnSync(process.execPath, [bin], {
      cwd: repoRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        KNOLO_MCP_CONFIG: path.join(tmpRoot, 'missing.json'),
      },
    });
    assert.notEqual(
      missing.status,
      0,
      'a missing KNOLO_MCP_CONFIG must fail closed'
    );

    // Drive the workspace MCP server the way the manifest does: env var, no --config.
    const child = spawn(process.execPath, [bin], {
      cwd: repoRoot,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, KNOLO_MCP_CONFIG: configPath },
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
          clientInfo: { name: 'gemini-smoke', version: '0.0.0' },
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
            host: 'gemini',
            server: 'workspace @knolo/mcp',
            config: 'KNOLO_MCP_CONFIG env var',
            tools: toolNames,
            receipts: auditFiles.length,
          },
          null,
          2
        )
      );
    } finally {
      child.kill('SIGKILL');
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
