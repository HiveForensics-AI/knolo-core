import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const bin = fileURLToPath(new URL('../bin/knolo-mcp.mjs', import.meta.url));

// A text-only host must be able to build the next call from the JSON block.
async function readText(client, name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  assert.notEqual(result.isError, true, result.content[0]?.text);
  assert.equal(result.content[0].type, 'text', name);
  const body = JSON.parse(result.content[0].text);
  assert.deepEqual(body, result.structuredContent, name);
  return body;
}

test('stdio text clients can follow pinned UTF-8 byte offsets across two page breaks', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-mcp-text-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const principal = 'mcp:reader';
  const policy = {
    version: 1,
    default: 'deny',
    rules: ['query', 'read'].map((action) => ({
      action,
      effect: 'allow',
      principal,
      kind: 'chunk',
    })),
  };
  const prefix = 'Refunds: café ';
  const middle = '📦 shipped… ';
  const suffix = '東京';
  const bytes = Buffer.from(prefix + middle + suffix);
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes, meta: {} }],
  });
  const mount = {
    id: 'orders',
    path: path.join(root, 'orders.v5'),
    sha256: createHash('sha256').update(image.bytes).digest('hex'),
    stateRoot: image.stateRoot,
    policyPath: path.join(root, 'policy.json'),
    agents: ['mcp'],
    principal,
  };
  const config = {
    agentId: 'mcp',
    auditDir: path.join(root, 'audit'),
    mounts: [mount],
    // The 17-byte cap cuts into 📦 on page one and 東 on page two.
    maxExcerptBytes: Buffer.byteLength(prefix) + 2,
  };
  const configPath = path.join(root, 'mcp.json');
  await writeFile(mount.path, image.bytes);
  await writeFile(mount.policyPath, JSON.stringify(policy));
  await writeFile(configPath, JSON.stringify(config));

  const client = new Client({ name: 'text-reader', version: '1.0.0' });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [bin, '--config', configPath],
      })
    );
    const { tools } = await client.listTools();
    const required = (name) => {
      const tool = tools.find((entry) => entry.name === name);
      assert.ok(tool, name);
      return [...(tool.inputSchema.required ?? [])].sort();
    };
    assert.deepEqual(required('knolo_status'), []);
    assert.deepEqual(required('knolo_search'), ['query']);
    assert.deepEqual(required('knolo_get'), [
      'imageId',
      'objectId',
      'stateRoot',
    ]);
    assert.deepEqual(required('knolo_verify'), []);

    const { mounts } = await readText(client, 'knolo_status');
    assert.equal(mounts[0].imageId, mount.id);
    assert.equal(mounts[0].stateRoot, mount.stateRoot);
    const { hits, receipts } = await readText(client, 'knolo_search', {
      query: 'refunds',
      imageIds: [mounts[0].imageId],
    });
    assert.equal(hits.length, 1);
    const [hit] = hits;
    assert.equal(hit.imageId, mounts[0].imageId);
    assert.equal(hit.excerpt, prefix);
    assert.equal(hit.start, 0);
    assert.equal(hit.end, Buffer.byteLength(prefix));
    assert.equal(hit.stateRoot, mounts[0].stateRoot);
    assert.match(hit.receiptId, /^qr_/);
    assert.equal(hit.receiptId, receipts[0].receiptId);

    const { imageId, objectId, stateRoot } = hit;
    const ref = { imageId, objectId, stateRoot };
    const first = await readText(client, 'knolo_get', ref);
    assert.equal(first.content, hit.excerpt);
    assert.equal(first.start, 0);
    assert.equal(first.end, hit.end);
    assert.deepEqual(
      await readText(client, 'knolo_get', {
        ...ref,
        start: null,
        end: null,
      }),
      first
    );
    const next = await readText(client, 'knolo_get', {
      ...ref,
      start: hit.end,
      end: null,
    });
    assert.equal(next.start, hit.end);
    assert.equal(next.end, Buffer.byteLength(prefix + middle));
    assert.equal(next.content, middle);
    assert.equal(next.imageId, imageId);
    assert.equal(next.objectId, objectId);
    assert.equal(next.stateRoot, stateRoot);
    // Each new request uses the byte offset from the prior JSON text block.
    const last = await readText(client, 'knolo_get', {
      ...ref,
      start: next.end,
    });
    assert.equal(last.start, next.end);
    assert.equal(last.end, bytes.length);
    assert.equal(last.content, suffix);
    assert.equal(last.imageId, imageId);
    assert.equal(last.objectId, objectId);
    assert.equal(last.stateRoot, stateRoot);
    assert.equal(hit.excerpt + next.content + last.content, bytes.toString());

    const { results } = await readText(client, 'knolo_verify', { imageId });
    assert.equal(results[0].valid, true);
    assert.equal(results[0].imageId, imageId);
    assert.equal(results[0].stateRoot, stateRoot);
    assert.equal(results[0].byteSha256, mount.sha256);
  } finally {
    await client.close();
  }
});
