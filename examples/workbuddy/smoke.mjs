// Exercise the two project files with the MCP client. No WorkBuddy login or model.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const local = (name) => fileURLToPath(new URL(name, import.meta.url));
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const temp = mkdtempSync(join(tmpdir(), 'knolo workbuddy-'));
const root = resolve(temp, '提货 demo');
const prepare = () =>
  spawnSync(process.execPath, [local('prepare.mjs'), root], {
    cwd: temp,
    encoding: 'utf8',
    timeout: 15000,
  });

async function check(id, folder, cutoff) {
  const project = join(root, folder);
  const { mcpServers } = read(join(project, '.workbuddy', 'mcp.json'));
  const config = join(root, id, 'knolo.json');
  assert.deepEqual(mcpServers, {
    knolo_pickup: {
      command: process.execPath,
      args: [local('../../packages/mcp/bin/knolo-mcp.mjs'), '--config', config],
    },
  });
  const pin = read(config).mounts[0];
  const client = new Client({ name: 'workbuddy-example', version: '1.0.0' });
  const transport = new StdioClientTransport({
    ...mcpServers.knolo_pickup,
    cwd: project,
    env: {},
  });
  async function call(name, args = {}) {
    const reply = await client.callTool({ name, arguments: args });
    assert.ok(!reply.isError, JSON.stringify(reply.content));
    return reply.structuredContent ?? JSON.parse(reply.content[0].text);
  }
  try {
    await client.connect(transport);
    const { mounts } = await call('knolo_status');
    assert.deepEqual(
      mounts.map((m) => m.imageId),
      [id]
    );
    assert.equal(mounts[0].status, 'ready');
    const { results } = await call('knolo_verify');
    assert.equal(results[0].valid, true);
    assert.equal(results[0].byteSha256, pin.sha256);

    // The same question goes to both servers. No image filter hints at a warehouse.
    async function lookup(code) {
      const { hits, receipts } = await call('knolo_search', {
        query: code,
        limit: 4,
      });
      assert.equal(receipts.length, 1);
      const { receiptId } = receipts[0];
      const audit = read(join(root, id, 'receipts', receiptId + '.json'));
      assert.equal(audit.imageId, id);
      assert.equal(audit.stateRoot, pin.stateRoot);
      assert.deepEqual(
        audit.returned.map((h) => h.objectId).sort(),
        hits.map((h) => h.objectId).sort()
      );
      const exact = [];
      for (const { imageId, stateRoot, objectId } of hits) {
        assert.equal(imageId, id);
        assert.equal(stateRoot, pin.stateRoot);
        const { content } = await call('knolo_get', {
          imageId,
          stateRoot,
          objectId,
        });
        // PICKUP420 may rank ahead of PICKUP42. Never pick by rank alone.
        if (content.split(' · ')[0] === code) exact.push(content);
      }
      if (!exact.length) return 'unknown';
      if (exact.length > 1) return 'conflict';
      return exact[0];
    }

    const answer = await lookup('PICKUP42');
    assert.equal(
      answer,
      `PICKUP42 · ${folder} · 当日提货截止 ${cutoff}（含），超过截止时间请次日提货。`
    );
    assert.match(await lookup('PICKUP420'), /^PICKUP420 · .*19:00/);
    assert.equal(await lookup('PICKUP4'), 'unknown');
    assert.equal(await lookup('PICKUP404'), 'unknown');
    assert.equal(await lookup('PICKUP88'), 'conflict');
    console.log(`${answer} | 5 queries and receipts checked`);
  } finally {
    await client.close();
  }
}

try {
  const result = prepare();
  assert.equal(result.status, 0, result.stderr);
  assert.match(prepare().stderr, /EEXIST/);
  await check('east', 'East 东仓', '16:00');
  await check('west', 'West 西仓', '16:30');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
