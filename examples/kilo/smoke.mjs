// Offline smoke test for examples/kilo (Kilo Code mcp.jsonc).
// Validates the JSONC config shape Kilo Code reads, then runs the workspace
// @knolo/mcp stdio server against the pinned examples/glama image with an
// explicit --config argument. Checks initialize, tools/list, knolo_status,
// knolo_search + receipt creation, and confirms a missing config fails closed.
// Usage: node examples/kilo/smoke.mjs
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

// Kilo Code stores mcp.jsonc with comments and trailing commas (JSONC).
// Strip comments and trailing commas, then parse as JSON.
function parseJsonc(text) {
  const withoutComments = text.replace(/\/\/[^\n\r]*/g, '');
  const withoutTrailing = withoutComments.replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(withoutTrailing);
}

test('kilo mcp.jsonc starts the published stdio server', async () => {
  const example = parseJsonc(
    await readFile(path.join(here, 'kilo.jsonc'), 'utf8')
  );
  const server = example?.mcp?.servers?.knolo;
  assert.ok(server, 'kilo.jsonc must define mcp.servers.knolo');
  assert.equal(server.type, 'local', 'the Kilo Code server must be local');
  assert.equal(
    server.codemode,
    false,
    'the Kilo Code server must not be codemode'
  );
  const command = server.command;
  assert.ok(Array.isArray(command), 'command must be an argv array');
  assert.equal(command[0], 'npx', 'the Kilo Code example must start npx');
  assert.ok(
    command.includes(published),
    `the Kilo Code example must pin ${published}`
  );
  const configFlag = command.indexOf('--config');
  const exampleConfig = command[configFlag + 1];
  assert.ok(
    configFlag >= 0 &&
      typeof exampleConfig === 'string' &&
      path.posix.isAbsolute(exampleConfig),
    'the Kilo Code --config path must be absolute'
  );

  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const demoDir = path.join(repoRoot, 'examples/glama');
  const pins = JSON.parse(
    await readFile(path.join(demoDir, 'pins.json'), 'utf8')
  );

  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-kilo-smoke-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'kilo-code',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(demoDir, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demoDir, 'policy.json'),
          agents: ['kilo-code'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    // Fail-closed check: a missing config must exit non-zero before serving.
    const missing = spawnSync(
      process.execPath,
      [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must fail closed');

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
          clientInfo: { name: 'kilo-smoke', version: '0.0.0' },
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
            host: 'kilo-code',
            server: 'workspace @knolo/mcp',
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
