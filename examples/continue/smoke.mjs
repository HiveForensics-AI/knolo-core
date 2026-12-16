// Offline smoke test for examples/continue/knolo.yaml.
// Parses the Continue YAML extensions block, validates the shape, runs the
// workspace @knolo/mcp stdio server against the pinned examples/glama image,
// checks initialize, tools/list, knolo_status, knolo_search + receipt creation,
// and confirms a missing config fails closed.
// Usage: node examples/continue/smoke.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

const configText = await readFile(path.join(here, 'knolo.yaml'), 'utf8');
const example = YAML.parse(configText);
const servers = Array.isArray(example?.mcpServers) ? example.mcpServers : [];
const server = servers.find((s) => s.name === 'Knolo');
assert.ok(server, 'knolo.yaml must define an mcpServers entry named Knolo');
assert.equal(server.type, 'stdio', 'Continue extension type must be stdio');
assert.equal(server.command, 'npx', 'Continue example must start npx');
const args = Array.isArray(server.args) ? server.args : [];
assert.ok(args.includes('@knolo/mcp@0.2.5'), 'must pin @knolo/mcp@0.2.5');
const configFlag = args.indexOf('--config');
assert.ok(configFlag >= 0, 'must pass --config');

const bin = path.join(repoRoot, 'packages/mcp/bin/knolo-mcp.mjs');
const demoDir = path.join(repoRoot, 'examples/glama');
const pins = JSON.parse(await readFile(path.join(demoDir, 'pins.json'), 'utf8'));

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-continue-smoke-'));
try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  const config = {
    agentId: 'continue',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(demoDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demoDir, 'policy.json'),
        agents: ['continue'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  // Fail-closed: a missing config must exit non-zero before serving.
  const missing = spawnSync(process.execPath, [bin, '--config', path.join(tmpRoot, 'missing.json')], {
    cwd: repoRoot, encoding: 'utf8',
  });
  assert.notEqual(missing.status, 0, 'missing config must fail closed');

  const child = spawn(process.execPath, [bin, '--config', configPath], {
    cwd: repoRoot, stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdoutBuf = '', stderrBuf = '';
  const messages = [];
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk;
    const lines = stdoutBuf.split('\n');
    stdoutBuf = lines.pop() ?? '';
    for (const line of lines) {
      const t = line.trim();
      if (t.startsWith('{')) messages.push(JSON.parse(t));
    }
  });
  child.stderr.on('data', (chunk) => { stderrBuf += chunk; });
  const send = (payload) => child.stdin.write(`${JSON.stringify(payload)}\n`);
  const waitForId = (id, timeoutMs = 15000) => new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      const found = messages.find((m) => m.id === id);
      if (found) { clearInterval(timer); resolve(found); return; }
      if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for id=${id}. stderr=${stderrBuf}`));
      }
    }, 20);
  });

  try {
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {
      protocolVersion: '2025-11-25', capabilities: {},
      clientInfo: { name: 'continue-smoke', version: '0.0.0' },
    } });
    const initResp = await waitForId(1);
    assert.equal(initResp.result?.serverInfo?.name, 'knolo');

    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const listResp = await waitForId(2);
    const toolNames = (listResp.result?.tools ?? []).map((t) => t.name).sort();
    for (const name of ['knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify']) {
      assert.ok(toolNames.includes(name), `missing tool ${name}`);
    }

    send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'knolo_status', arguments: {} } });
    assert.ok(!(await waitForId(3)).error, 'knolo_status should succeed');

    send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: {
      name: 'knolo_search', arguments: { imageId: 'glama-demo', query: 'policy', limit: 3 },
    } });
    const searchResp = await waitForId(4);
    assert.ok(!searchResp.error, 'knolo_search should succeed');
    const searchText = (searchResp.result?.content ?? []).map((i) => i.text ?? '').join('\n');
    assert.match(searchText, /qr_[a-f0-9]{24}/, 'search must return a qr_ receipt');

    const receipts = (await readdir(auditDir)).filter((n) => /^qr_[a-f0-9]{24}\.json$/.test(n));
    assert.ok(receipts.length >= 1, 'auditDir must contain a qr_ receipt');

    console.log(JSON.stringify({ ok: true, host: 'continue', tools: toolNames,
      receiptsWritten: receipts.length, missingConfigFailedClosed: true }, null, 2));
  } finally {
    child.stdin.end();
    child.kill();
  }
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
