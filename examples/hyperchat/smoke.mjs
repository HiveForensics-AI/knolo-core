import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const { command, args, env } = JSON.parse(
  await readFile(path.join(here, 'stdio.json'), 'utf8')
);

assert.equal(command, 'npx');
assert.deepEqual(args, ['-y', '@knolo/mcp@0.2.6']);
assert.deepEqual(env, {
  KNOLO_MCP_CONFIG: '/absolute/path/to/knolo-mcp.json',
});

if (process.argv.length === 3 && process.argv[2] === '--check-config') {
  console.log('HyperChat stdio example config passed.');
} else {
  assert.equal(process.argv.length, 2, 'Usage: node smoke.mjs [--check-config]');
  await smoke();
}

async function smoke() {
  const bin = path.join(repo, 'packages/mcp/bin/knolo-mcp.mjs');
  const demo = path.join(repo, 'examples/glama');
  const pins = JSON.parse(await readFile(path.join(demo, 'pins.json'), 'utf8'));
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'knolo hyperchat '));

  try {
    const auditDir = path.join(tmp, 'audit');
    const configPath = path.join(tmp, 'knolo mcp.json');
    await mkdir(auditDir);
    await writeFile(configPath, JSON.stringify({
      agentId: 'hyperchat',
      auditDir,
      mounts: [{
        id: 'glama-demo',
        path: path.join(demo, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demo, 'policy.json'),
        agents: ['hyperchat'],
        principal: 'mcp:reader',
      }],
    }));

    const absent = spawnSync(process.execPath, [bin], {
      encoding: 'utf8',
      env: { ...process.env, KNOLO_MCP_CONFIG: path.join(tmp, 'absent.json') },
      timeout: 5_000,
      windowsHide: true,
    });
    assert.ifError(absent.error);
    assert.ok(Number.isInteger(absent.status) && absent.status !== 0,
      'a missing config must fail closed');

    const child = spawn(process.execPath, [bin], {
      env: { ...process.env, KNOLO_MCP_CONFIG: configPath },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const closed = once(child, 'close');
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (chunk) => {
      stderr += chunk;
    });
    const output = createInterface({ input: child.stdout });
    const lines = output[Symbol.asyncIterator]();
    let nextId = 0;
    const send = (message) => {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
    };

    async function request(method, params) {
      const id = ++nextId;
      send({ id, method, params });
      // Each request is sequential, so there is only one outstanding reader.
      const timer = setTimeout(() => child.kill(), 10_000);
      try {
        for (;;) {
          const line = await lines.next();
          assert.ok(!line.done, `server exited waiting for ${method}: ${stderr}`);
          if (!line.value.trim()) continue;
          const reply = JSON.parse(line.value);
          if (reply.id !== id) continue;
          assert.ok(!reply.error, `${method}: ${JSON.stringify(reply.error)}`);
          return reply.result;
        }
      } finally {
        clearTimeout(timer);
      }
    }

    try {
      const init = await request('initialize', {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'hyperchat-smoke', version: '0.0.0' },
      });
      assert.equal(init.serverInfo.name, 'knolo');
      send({ method: 'notifications/initialized' });
      const list = await request('tools/list');
      assert.deepEqual(list.tools.map((tool) => tool.name).sort(), [
        'knolo_get', 'knolo_search', 'knolo_status', 'knolo_verify',
      ]);

      const result = await request('tools/call', {
        name: 'knolo_search',
        arguments: { imageId: 'glama-demo', query: 'policy', limit: 3 },
      });
      assert.ok(!result.isError, 'search should succeed');
      const receipt = result.content.map((item) => item.text ?? '').join('\n')
        .match(/qr_[a-f0-9]{24}/)?.[0];
      assert.ok(receipt, 'search must return a receipt ID');
      assert.ok((await readdir(auditDir)).includes(`${receipt}.json`),
        'the receipt must also be written to auditDir');
      console.log('HyperChat environment-configured stdio smoke passed.');
    } finally {
      output.close();
      child.stdin.end();
      child.kill();
      await closed;
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
