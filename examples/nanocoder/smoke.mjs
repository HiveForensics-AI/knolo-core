import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const demo = path.join(root, 'examples/glama');
const bin = path.join(root, 'packages/mcp/bin/knolo-mcp.mjs');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

test('Nanocoder pins stdio without pre-approving tools', async () => {
  const config = await readJson(new URL('mcp.json', import.meta.url));
  assert.deepEqual(config.mcpServers.knolo, {
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@knolo/mcp@0.2.6', '--config', '/absolute/knolo-mcp.json'],
  });
});

// Exercise the workspace server directly. Never execute npx or a command
// supplied by a user's .mcp.json during the offline check.
async function session(configPath, run) {
  const child = spawn(process.execPath, [bin, '--config', configPath], {
    cwd: root,
    stdio: ['pipe', 'pipe', 'inherit'],
    timeout: 30000,
  });
  const closed = new Promise((resolve) => child.once('close', resolve));
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const replies = lines[Symbol.asyncIterator]();
  let id = 0;
  function send(message) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  }
  async function request(method, params) {
    send({ id: ++id, method, params });
    for (;;) {
      const { done, value } = await replies.next();
      assert.ok(!done, `Server stopped before replying to ${method}`);
      const reply = JSON.parse(value);
      if (reply.id === undefined) continue;
      assert.equal(reply.id, id);
      assert.ifError(reply.error);
      return reply.result;
    }
  }
  async function call(name, args) {
    const result = await request('tools/call', { name, arguments: args });
    assert.notEqual(result.isError, true, result.content?.[0]?.text);
    return result.structuredContent;
  }
  try {
    await request('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'nanocoder-smoke', version: '1.0.0' },
    });
    send({ method: 'notifications/initialized' });
    const { tools } = await request('tools/list', {});
    // Nanocoder only exposes tools annotated read-only in plan mode.
    for (const name of [
      'knolo_search',
      'knolo_get',
      'knolo_status',
      'knolo_verify',
    ]) {
      const tool = tools.find((entry) => entry.name === name);
      assert.equal(tool?.annotations?.readOnlyHint, true, name);
    }
    return await run(call);
  } finally {
    child.stdin.end();
    child.kill();
    await closed;
  }
}

test('a new session reopens the pinned refund passage', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nanocoder-knolo-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const auditDir = path.join(dir, 'audit');
  await mkdir(auditDir);
  const image = path.join(demo, 'demo.v5');
  const { sha256, stateRoot } = await readJson(path.join(demo, 'pins.json'));
  const digest = createHash('sha256')
    .update(await readFile(image))
    .digest('hex');
  assert.equal(digest, sha256);
  const agentId = 'nanocoder';
  const imageId = 'glama-demo';
  const configPath = path.join(dir, 'knolo-mcp.json');
  const mount = {
    id: imageId,
    path: image,
    sha256,
    stateRoot,
    policyPath: path.join(demo, 'policy.json'),
    principal: 'mcp:reader',
    agents: [agentId],
  };
  await writeFile(
    configPath,
    JSON.stringify({ agentId, auditDir, mounts: [mount] })
  );

  const { hits, receipts } = await session(configPath, (call) =>
    call('knolo_search', {
      query: 'enterprise refunds',
      imageIds: [imageId],
      limit: 1,
    })
  );
  assert.equal(hits.length, 1);
  const [hit] = hits;
  assert.equal(hit.imageId, imageId);
  assert.equal(hit.stateRoot, stateRoot);
  assert.match(hit.excerpt, /within 30 days/);
  const { receiptId } = receipts[0];
  assert.match(receiptId, /^qr_[a-f0-9]{24}$/);
  assert.equal(hit.receiptId, receiptId);
  const receipt = await readJson(path.join(auditDir, `${receiptId}.json`));
  assert.equal(receipt.version, 'openclaw-knolo-query-v1');
  assert.equal(receipt.caller.agentId, agentId);
  assert.equal(receipt.stateRoot, stateRoot);
  assert.ok(receipt.returned.some((item) => item.objectId === hit.objectId));

  const bookmark = { imageId, objectId: hit.objectId, stateRoot };
  const passage = await session(configPath, async (call) => {
    const { results } = await call('knolo_verify', { imageId });
    assert.equal(results.length, 1);
    assert.equal(results[0].valid, true);
    assert.equal(results[0].stateRoot, stateRoot);
    assert.equal(results[0].byteSha256, sha256);
    return call('knolo_get', bookmark);
  });
  assert.equal(passage.content, hit.excerpt);
});
