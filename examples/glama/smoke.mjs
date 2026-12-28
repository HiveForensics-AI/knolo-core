// Offline smoke for the Glama catalog demo. The example pins a V5 Knowledge
// Image (`demo.v5`) with `pins.json`, and `prepare.mjs` is the script that
// regenerates both from the committed `docs/` directory. `start.mjs` is the
// start command Glama's admin page is told to use, and it wires the same
// image into the stdio MCP server. Nothing in CI re-ran any of that, so a
// core change that altered image derivation would silently invalidate the
// pinned catalog entry Glama checks, and a server or config regression would
// only surface the first time someone deployed the start command.
//
// The smoke does three things, all offline:
//   1. verifies the committed demo.v5 and policy.json against pins.json
//      (byte sha256 and state root);
//   2. re-runs prepare.mjs in a throwaway sibling copy and asserts it
//      reproduces the committed demo.v5, policy.json and pins.json
//      byte-for-byte, so the shipped pins can never drift from the code;
//   3. starts the workspace stdio server the way start.mjs does (same config
//      shape, same mount, agentId mcp, fail-closed on a missing config) and
//      drives initialize -> tools/list -> knolo_status -> knolo_search,
//      asserting a qr_ receipt lands in the audit directory.
//
// Usage: node examples/glama/smoke.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const node = process.execPath;

test('the Glama demo image matches its pins and still serves over stdio', async () => {
  const pins = JSON.parse(await readFile(path.join(here, 'pins.json'), 'utf8'));
  const imageBytes = await readFile(path.join(here, 'demo.v5'));

  // 1. The committed image must match the recorded byte sha256.
  const sha256 = createHash('sha256').update(imageBytes).digest('hex');
  assert.equal(sha256, pins.sha256, 'demo.v5 sha256 must match pins.json');
  assert.match(
    pins.stateRoot,
    /^sha256-[a-f0-9]{64}$/,
    'pins.json must record a state root'
  );

  // 2. prepare.mjs must regenerate the committed artifacts byte-for-byte.
  const dir = path.join(
    repoRoot,
    'examples',
    `.glama-smoke-${process.pid}-${Date.now()}`
  );
  await mkdir(path.dirname(dir), { recursive: true });
  await cp(here, dir, { recursive: true });
  try {
    const prepare = spawnSync(node, [path.join(dir, 'prepare.mjs')], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    assert.equal(
      prepare.status,
      0,
      `prepare.mjs must exit 0\nstdout:\n${prepare.stdout}\nstderr:\n${prepare.stderr}`
    );
    assert.equal(
      prepare.stdout.trim(),
      `${pins.sha256}\n${pins.stateRoot}`,
      'prepare.mjs must print the pinned sha256 and state root'
    );
    for (const name of ['demo.v5', 'policy.json', 'pins.json']) {
      const regenerated = await readFile(path.join(dir, name));
      const committed = await readFile(path.join(here, name));
      assert.ok(
        regenerated.equals(committed),
        `prepare.mjs must reproduce the committed ${name} byte-for-byte`
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  // 3. Drive the server the way start.mjs starts it.
  const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
  const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-glama-smoke-'));
  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'mcp',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: path.join(here, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(here, 'policy.json'),
          agents: ['mcp'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

    // Fail-closed check: a missing config must exit non-zero before serving.
    const missing = spawnSync(
      node,
      [bin, '--config', path.join(tmpRoot, 'missing-knolo-mcp.json')],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(missing.status, 0, 'missing config must fail closed');

    const child = spawn(node, [bin, '--config', configPath], {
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
          clientInfo: { name: 'glama-smoke', version: '0.0.0' },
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
    } finally {
      child.stdin.end();
      child.kill();
    }
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
