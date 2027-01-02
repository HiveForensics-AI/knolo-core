// Offline smoke test for examples/koog/mcp.json.
// Validates the Koog MCP config shape, then runs the workspace @knolo/mcp stdio
// server against the pinned examples/glama image and checks the full read-only
// contract a Koog AIAgent relies on: initialize, tools/list, knolo_status,
// knolo_search, knolo_get, knolo_verify, a qr_ receipt on disk, and fail-closed
// behaviour for a missing config.
//
// Node.js built-ins only. Does not call npx, does not touch the network.
// Usage: node examples/koog/smoke.mjs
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

// 1. Validate the shipped Koog MCP config.
const example = JSON.parse(await readFile(path.join(here, 'mcp.json'), 'utf8'));
const server = example?.mcpServers?.knolo;
assert.ok(server, 'mcp.json must define mcpServers.knolo');
assert.equal(server.command, 'npx', 'Koog example must start npx');
assert.ok(
  Array.isArray(server.args) && server.args.includes('@knolo/mcp@0.2.5'),
  'Koog example must pin @knolo/mcp@0.2.5'
);
const configFlag = server.args.indexOf('--config');
const exampleConfig = server.args[configFlag + 1];
assert.ok(
  configFlag >= 0 &&
    typeof exampleConfig === 'string' &&
    path.posix.isAbsolute(exampleConfig),
  'Koog --config path must be absolute'
);

const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(await readFile(path.join(demoDir, 'pins.json'), 'utf8'));

// MCP tools answer with both human-readable `content` text and
// `structuredContent`; prefer the structured form when present.
const payload = (resp) => {
  if (resp?.result?.structuredContent) return resp.result.structuredContent;
  const text = (resp?.result?.content ?? [])
    .map((item) => item.text ?? '')
    .join('\n');
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-koog-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const config = {
    agentId: 'koog',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(demoDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demoDir, 'policy.json'),
        agents: ['koog'],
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

  // Drive the local workspace MCP server over stdio, as Koog does.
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

  const send = (msg) => {
    child.stdin.write(`${JSON.stringify(msg)}\n`);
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

  let nextId = 10;
  const callTool = async (name, args) => {
    const id = nextId++;
    send({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name, arguments: args },
    });
    const resp = await waitForId(id);
    assert.ok(!resp.error, `${name} must not return a JSON-RPC error`);
    assert.ok(!resp.result?.isError, `${name} must not return a tool error`);
    return resp;
  };

  try {
    // -- initialize ---------------------------------------------------------
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'koog-smoke', version: '0.0.0' },
      },
    });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');
    assert.ok(
      typeof initResp.result?.protocolVersion === 'string',
      'initialize must negotiate a protocol version'
    );
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });

    // -- tools/list ---------------------------------------------------------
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

    // -- knolo_status -------------------------------------------------------
    const status = payload(await callTool('knolo_status', {}));
    assert.ok(Array.isArray(status?.mounts), 'knolo_status must return mounts');
    const mount = status.mounts.find((m) => m.imageId === 'glama-demo');
    assert.ok(mount, 'knolo_status must list the glama-demo mount');
    assert.equal(
      mount.stateRoot,
      pins.stateRoot,
      'knolo_status stateRoot must match the pin'
    );

    // -- knolo_search -------------------------------------------------------
    const searchResp = await callTool('knolo_search', {
      query: 'knolo',
      imageIds: ['glama-demo'],
      limit: 3,
    });
    const searchRaw = (searchResp.result?.content ?? [])
      .map((item) => item.text ?? '')
      .join('\n');
    assert.match(searchRaw, /qr_[a-f0-9]{24}/, 'search must return a qr_ receipt');
    const search = payload(searchResp);
    assert.ok(
      Array.isArray(search?.hits) && search.hits.length > 0,
      'knolo_search must return at least one hit for the demo image'
    );
    assert.equal(
      search.receipts?.[0]?.stateRoot,
      pins.stateRoot,
      'search receipt must record the pinned state root'
    );
    const hit = search.hits[0];
    assert.ok(
      typeof hit.objectId === 'string' && hit.objectId.length > 0,
      'search hit must carry an objectId for knolo_get'
    );

    // -- knolo_get ----------------------------------------------------------
    const got = payload(
      await callTool('knolo_get', {
        imageId: hit.imageId ?? 'glama-demo',
        objectId: hit.objectId,
        stateRoot: hit.stateRoot ?? pins.stateRoot,
      })
    );
    assert.equal(got?.objectId, hit.objectId, 'knolo_get must echo the objectId');
    assert.ok(
      typeof got?.content === 'string' && got.content.length > 0,
      'knolo_get must return the evidence bytes'
    );
    assert.equal(got.stateRoot, pins.stateRoot, 'knolo_get must honour the pin');

    // -- knolo_verify -------------------------------------------------------
    const verify = payload(await callTool('knolo_verify', { imageId: 'glama-demo' }));
    const verdict = verify?.results?.[0];
    assert.ok(verdict, 'knolo_verify must report a result');
    assert.equal(verdict.valid, true, 'knolo_verify must confirm the pin');
    assert.equal(verdict.byteSha256, pins.sha256, 'verify must match the pinned sha256');
    assert.equal(verdict.stateRoot, pins.stateRoot, 'verify must match the pinned root');

    // -- receipts -----------------------------------------------------------
    const auditFiles = (await readdir(auditDir)).filter((name) =>
      /^qr_[a-f0-9]{24}\.json$/.test(name)
    );
    assert.ok(auditFiles.length >= 1, 'auditDir must contain a qr_ receipt file');

    console.log(
      JSON.stringify(
        {
          ok: true,
          host: 'koog',
          transport: 'stdio',
          tools: toolNames,
          mounts: status.mounts.length,
          hits: search.hits.length,
          objectId: hit.objectId,
          verifyValid: verdict.valid,
          receiptsWritten: auditFiles.length,
          missingConfigFailedClosed: true,
          kotlinCompiled: false,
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
