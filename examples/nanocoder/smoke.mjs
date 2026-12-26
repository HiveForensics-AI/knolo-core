import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const root = fileURLToPath(new URL('../../', import.meta.url));
const demo = path.join(root, 'examples/glama');
const bin = path.join(root, 'packages/mcp/bin/knolo-mcp.mjs');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

test('Nanocoder pins stdio without pre-approving tools', async () => {
  const config = await readJson(new URL('mcp.json', import.meta.url));
  assert.deepEqual(config.mcpServers.knolo, {
    transport: 'stdio',
    command: 'npx',
    args: ['-y', '@knolo/mcp@0.2.6', '--config', '$KNOLO_MCP_CONFIG'],
  });
});

test('an empty config path fails before the server starts', () => {
  // Nanocoder substitutes an empty string for an unset environment variable.
  const result = spawnSync(process.execPath, [bin, '--config', ''], {
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /QUERY_INVALID: --config requires an absolute path/
  );
  assert.equal(result.stdout, '');
});

// Nanocoder presents text blocks to the model. Exercise that path even when
// the same result is also available as structured data.
async function call(client, name, args) {
  const result = await client.callTool({ name, arguments: args });
  assert.notEqual(result.isError, true, result.content[0]?.text);
  assert.equal(result.content[0].type, 'text');
  const text = JSON.parse(result.content[0].text);
  assert.deepEqual(text, result.structuredContent);
  return text;
}

async function session(configPath, run) {
  const client = new Client({ name: 'nanocoder-smoke', version: '1.0.0' });
  // Launch the local workspace build without executing npx or user commands.
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [bin, '--config', configPath],
    cwd: root,
  });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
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
    return await run(client);
  } finally {
    await client.close();
  }
}

test('a bookmark survives restarts but detects a replaced image', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'nanocoder knolo-'));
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
  const configure = (entry) =>
    writeFile(
      configPath,
      JSON.stringify({ agentId, auditDir, mounts: [entry] })
    );
  await configure(mount);

  const search = { query: 'enterprise refunds', imageIds: [imageId], limit: 1 };
  const { hits, receipts } = await session(configPath, async (client) => {
    const { mounts } = await call(client, 'knolo_status', {});
    assert.equal(mounts.length, 1);
    assert.equal(mounts[0].imageId, imageId);
    assert.equal(mounts[0].stateRoot, stateRoot);
    assert.equal(mounts[0].status, 'ready');
    return call(client, 'knolo_search', search);
  });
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
  const passage = await session(configPath, async (client) => {
    const { results } = await call(client, 'knolo_verify', { imageId });
    assert.equal(results.length, 1);
    assert.equal(results[0].valid, true);
    assert.equal(results[0].stateRoot, stateRoot);
    assert.equal(results[0].byteSha256, sha256);
    // A well-formed root for a different image state must not silently
    // resolve to the passage in the current mount.
    const stale = await client.callTool({
      name: 'knolo_get',
      arguments: { ...bookmark, stateRoot: 'sha256-' + '0'.repeat(64) },
    });
    assert.equal(stale.isError, true);
    assert.match(stale.content[0].text, /^STATE_ROOT_MISMATCH:/);
    return call(client, 'knolo_get', bookmark);
  });
  assert.equal(passage.content, hit.excerpt);

  // Keep the logical image ID. Only the temporary mount changes, never the
  // checked-in Glama fixture or the bookmark the user saved.
  const revised = 'Enterprise refunds are available within 14 days.';
  const next = createKnowledgeImageV5({
    policy: await readJson(mount.policyPath),
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(revised),
        meta: { namespace: 'support', source: 'refunds.md' },
      },
    ],
  });
  assert.notEqual(next.stateRoot, stateRoot);
  const replacement = path.join(dir, 'revised.v5');
  await writeFile(replacement, next.bytes);
  await configure({
    ...mount,
    path: replacement,
    sha256: createHash('sha256').update(next.bytes).digest('hex'),
    stateRoot: next.stateRoot,
  });

  await session(configPath, async (client) => {
    const old = await client.callTool({
      name: 'knolo_get',
      arguments: bookmark,
    });
    assert.equal(old.isError, true);
    assert.match(old.content[0].text, /^STATE_ROOT_MISMATCH:/);

    const fresh = await call(client, 'knolo_search', search);
    assert.equal(fresh.hits.length, 1);
    const [updated] = fresh.hits;
    assert.equal(updated.imageId, imageId);
    assert.equal(updated.stateRoot, next.stateRoot);
    assert.equal(updated.excerpt, revised);
    const reopened = await call(client, 'knolo_get', {
      imageId,
      objectId: updated.objectId,
      stateRoot: updated.stateRoot,
    });
    assert.equal(reopened.content, revised);
  });
});
