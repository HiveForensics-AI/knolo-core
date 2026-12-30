// Offline end-to-end smoke test for examples/sim-studio-knolo.
// Validates Sim Studio's Streamable HTTP MCP JSON schema, verifies fail-closed
// auth/method/content-type/size/config checks, starts bridge.mjs against the
// pinned examples/glama/demo.v5 image over real local @knolo/mcp stdio, and
// invokes initialize, tools/list, knolo_status, and knolo_search over HTTP.
// Usage: node examples/sim-studio-knolo/smoke-test.mjs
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
import readline from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const bridgePath = path.join(here, 'bridge.mjs');
const mcpBin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');

async function startBridgeProcess(args, env = {}) {
  const child = spawn(process.execPath, [bridgePath, ...args], {
    cwd: repoRoot,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  const startup = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Bridge startup timed out. stderr=${stderr}`));
    }, 15000);
    rl.once('line', (line) => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(line));
      } catch (err) {
        reject(new Error(`Bad startup line "${line}": ${err.message}. stderr=${stderr}`));
      }
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Bridge exited early (${code}). stderr=${stderr}`));
    });
  });
  const stop = async () => {
    rl.close();
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise((resolve) => child.once('exit', resolve));
    }
  };
  return { child, startup, stop, stderr: () => stderr };
}

test('sim-studio-knolo Streamable HTTP bridge serves pinned MCP image end-to-end', async () => {
  // 1. Validate Sim Studio Edit JSON example schema (Streamable HTTP only, no stdio command).
  const simExample = JSON.parse(
    await readFile(path.join(here, 'sim-mcp.example.json'), 'utf8')
  );
  const simEntry = simExample?.mcpServers?.knolo;
  assert.ok(simEntry, 'sim-mcp.example.json must define mcpServers.knolo');
  assert.equal(typeof simEntry.url, 'string', 'Sim entry must declare a url');
  assert.match(simEntry.url, /^https?:\/\/.+\/mcp$/, 'Sim URL must target Streamable HTTP /mcp');
  assert.equal(
    simEntry.command,
    undefined,
    'Sim Studio rejects local stdio command entries'
  );
  assert.equal(
    simEntry.args,
    undefined,
    'Sim Studio rejects local stdio args entries'
  );
  assert.match(
    simEntry.headers?.Authorization ?? '',
    /^Bearer /,
    'Sim example documents Bearer Authorization header'
  );

  // 2. Validate @knolo/mcp config example schema.
  const knoloExample = JSON.parse(
    await readFile(path.join(here, 'knolo-mcp.example.json'), 'utf8')
  );
  assert.equal(knoloExample.agentId, 'sim-studio');
  assert.ok(Array.isArray(knoloExample.mounts) && knoloExample.mounts.length === 1);
  assert.ok(knoloExample.mounts[0].agents.includes('sim-studio'));

  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-sim-studio-smoke-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const demoDir = path.join(repoRoot, 'examples/glama');
    const pins = JSON.parse(await readFile(path.join(demoDir, 'pins.json'), 'utf8'));
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    await writeFile(
      configPath,
      `${JSON.stringify(
        {
          agentId: 'sim-studio',
          auditDir,
          mounts: [
            {
              id: 'glama-demo',
              path: path.join(demoDir, 'demo.v5'),
              sha256: pins.sha256,
              stateRoot: pins.stateRoot,
              policyPath: path.join(demoDir, 'policy.json'),
              agents: ['sim-studio'],
              principal: 'mcp:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );

    // 3. Fail-closed check: missing config exits non-zero.
    const missingCfg = spawnSync(
      process.execPath,
      [bridgePath, '--config', path.join(tmpRoot, 'does-not-exist.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missingCfg.status, 0, 'missing config must fail closed');

    // 4. Fail-closed check: non-loopback bind refused without explicit opt-in & token.
    const nonLoopback = spawnSync(
      process.execPath,
      [bridgePath, '--config', configPath, '--host', '0.0.0.0'],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(nonLoopback.status, 0, 'non-loopback bind without opt-in must fail closed');

    // 5. Launch real loopback bridge subprocess mounting pinned demo.v5 over @knolo/mcp stdio.
    const token = 'smoke-test-token-sim-studio-knolo';
    const bridge = await startBridgeProcess([
      '--config',
      configPath,
      '--host',
      '127.0.0.1',
      '--port',
      '0',
      '--token',
      token,
      '--mcp-bin',
      mcpBin,
      '--max-bytes',
      '4096',
    ]);
    try {
      assert.equal(bridge.startup.ready, true);
      assert.equal(bridge.startup.authRequired, true);
      const url = bridge.startup.url;
      const healthUrl = bridge.startup.healthz;

      // Health endpoint works and discloses no secrets/paths.
      const healthRes = await fetch(healthUrl);
      assert.equal(healthRes.status, 200);
      const health = await healthRes.json();
      assert.equal(health.ok, true);
      assert.equal(health.mcpAlive, true);
      assert.equal(JSON.stringify(health).includes(token), false);
      assert.equal(JSON.stringify(health).includes(tmpRoot), false);

      // Auth & HTTP negative controls.
      const unauthRes = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 99, method: 'tools/list' }),
      });
      assert.equal(unauthRes.status, 401, 'missing Bearer token must return 401');

      const badAuthRes = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer wrong-token',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 98, method: 'tools/list' }),
      });
      assert.equal(badAuthRes.status, 401, 'wrong Bearer token must return 401');

      const authHeaders = { authorization: `Bearer ${token}` };

      const badMethodRes = await fetch(url, { method: 'PUT', headers: authHeaders });
      assert.equal(badMethodRes.status, 405, 'PUT /mcp must return 405');

      const badTypeRes = await fetch(url, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'text/plain' },
        body: 'not json',
      });
      assert.equal(badTypeRes.status, 415, 'non-JSON content-type must return 415');

      const badJsonRes = await fetch(url, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: '{bad',
      });
      assert.equal(badJsonRes.status, 400, 'invalid JSON must return 400');

      const tooBigRes = await fetch(url, {
        method: 'POST',
        headers: { ...authHeaders, 'content-type': 'application/json' },
        body: JSON.stringify({ padding: 'x'.repeat(5000) }),
      });
      assert.equal(tooBigRes.status, 413, 'oversized payload must return 413');

      const rpc = async (payload) => {
        const res = await fetch(url, {
          method: 'POST',
          headers: { ...authHeaders, 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        return { res, body: res.status === 202 ? null : await res.json() };
      };

      // 6. Full Streamable HTTP MCP session against real @knolo/mcp stdio.
      const init = await rpc({
        jsonrpc: '2.0',
        id: 'init-1',
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: 'sim-studio-smoke', version: '1.0.0' },
        },
      });
      assert.equal(init.res.status, 200);
      assert.ok(init.res.headers.get('mcp-session-id'), 'returns Mcp-Session-Id header');
      assert.equal(init.body?.id, 'init-1', 'preserves caller JSON-RPC id');
      assert.equal(init.body?.result?.serverInfo?.name, 'knolo');

      const initialized = await rpc({
        jsonrpc: '2.0',
        method: 'notifications/initialized',
      });
      assert.equal(initialized.res.status, 202, 'notification returns 202 Accepted');

      const list = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
      assert.equal(list.res.status, 200);
      const toolNames = (list.body?.result?.tools ?? []).map((t) => t.name).sort();
      for (const name of ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify']) {
        assert.ok(toolNames.includes(name), `missing tool ${name}`);
      }

      const status = await rpc({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'knolo_status', arguments: {} },
      });
      assert.equal(status.res.status, 200);
      assert.ok(!status.body?.error, 'knolo_status should succeed');

      const search = await rpc({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'knolo_search',
          arguments: { imageId: 'glama-demo', query: 'policy', limit: 3 },
        },
      });
      assert.equal(search.res.status, 200);
      assert.ok(!search.body?.error, 'knolo_search should succeed');
      const searchText = (search.body?.result?.content ?? [])
        .map((item) => item.text ?? '')
        .join('\n');
      assert.match(searchText, /qr_[a-f0-9]{24}/, 'search returns a qr_ receipt id');

      const auditFiles = (await readdir(auditDir)).filter((name) =>
        /^qr_[a-f0-9]{24}\.json$/.test(name)
      );
      assert.ok(auditFiles.length >= 1, 'auditDir must contain receipt JSON');
      const receipt = JSON.parse(await readFile(path.join(auditDir, auditFiles[0]), 'utf8'));
      assert.equal(receipt.byteSha256, pins.sha256, 'receipt matches pinned byteSha256');
      assert.equal(receipt.stateRoot, pins.stateRoot, 'receipt matches pinned stateRoot');

      const delRes = await fetch(url, { method: 'DELETE', headers: authHeaders });
      assert.equal(delRes.status, 204, 'DELETE /mcp returns 204');

      console.log(
        JSON.stringify(
          {
            ok: true,
            host: 'sim-studio',
            transport: 'streamable-http->stdio',
            tools: toolNames,
            receiptId: receipt.receiptId ?? auditFiles[0].replace(/\.json$/, ''),
            byteSha256: receipt.byteSha256,
            stateRoot: receipt.stateRoot,
            negativeControlsPassed: [
              'missingConfig',
              'nonLoopbackWithoutOptIn',
              'missingBearer401',
              'wrongBearer401',
              'badMethod405',
              'badContentType415',
              'invalidJson400',
              'oversizedBody413',
            ],
          },
          null,
          2
        )
      );
    } finally {
      await bridge.stop();
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
