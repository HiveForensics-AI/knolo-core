import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KnoloOpenClawService } from '@knolo/tools';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const json = async path => JSON.parse(await readFile(path, 'utf8'));

// Only the host supplies mounts. Browser messages never set a path or a pin.
export async function fixture() {
  const dir = join(import.meta.dirname, '../glama');
  const pins = await json(join(dir, 'pins.json'));
  return {
    id: 'glama-demo',
    path: join(dir, 'demo.v5'),
    policyPath: join(dir, 'policy.json'),
    sha256: pins.sha256,
    stateRoot: pins.stateRoot,
    agents: ['chat'],
    principal: 'mcp:reader',
  };
}

export async function openReader(mounts) {
  const scratch = resolve(tmpdir());
  const auditDir = await mkdtemp(join(scratch, 'knolo-chat-'));
  const client = new Client({ name: 'knolo-chat', version: '1.0.0' });
  async function close() {
    try {
      await client.close();
    } finally {
      assert.equal(dirname(auditDir), scratch);
      await rm(auditDir, { recursive: true, force: true });
    }
  }
  async function call(name, args) {
    const reply = await client.callTool({ name, arguments: args });
    if (reply.isError) throw new Error('Knolo tool failed');
    return reply.structuredContent ?? JSON.parse(reply.content[0].text);
  }
  try {
    const config = { auditDir, mounts };
    const verifier = await KnoloOpenClawService.create(config);
    const path = join(auditDir, 'config.json');
    await writeFile(path, JSON.stringify({ ...config, agentId: 'chat' }));
    const bin = fileURLToPath(new URL('../bin/knolo-mcp.mjs', import.meta.resolve('@knolo/mcp')));
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [bin, '--config', path],
    }));

    // Replay the exact receipt. A new search could look identical and still
    // be the wrong turn. Browser-supplied data never selects a receipt.
    async function replay(ref) {
      const { imageId, stateRoot, receiptId, objectId, start, end } = ref;
      const mount = mounts.find(m => m.id === imageId);
      assert.ok(mount);
      assert.equal(stateRoot, mount.stateRoot);
      assert.match(receiptId, /^qr_[a-f0-9]{24}$/);
      await verifier.verifyReceipt(receiptId);
      const record = await json(join(auditDir, receiptId + '.json'));
      assert.equal(record.receiptId, receiptId);
      assert.equal(record.imageId, imageId);
      assert.equal(record.stateRoot, stateRoot);
      assert.equal(record.byteSha256, mount.sha256);
      assert.equal(record.query, ref.query);
      assert.equal(record.queryResult.planRoot, ref.planRoot);
      assert.equal(record.queryResult.resultRoot, ref.resultRoot);
      assert.deepEqual(record.returned, [{ objectId, start, end }]);
    }

    async function lookup({ imageId, query }) {
      const { hits } = await call('knolo_search', { query, imageIds: [imageId], limit: 2 });
      if (hits.length !== 1 || hits[0].match !== 'all') return null;
      const { objectId, stateRoot, start, end, receiptId, planRoot, resultRoot } = hits[0];
      assert.equal(hits[0].imageId, imageId);
      const ref = { imageId, query, objectId, stateRoot, start, end, receiptId, planRoot, resultRoot };
      await replay(ref);
      return ref;
    }

    async function review(ref) {
      await replay(ref);
      const { imageId, stateRoot, objectId, start, end } = ref;
      const location = { imageId, stateRoot, objectId, start, end };
      const source = await call('knolo_get', location);
      for (const key of Object.keys(location)) assert.equal(source[key], location[key]);
      assert.equal(Buffer.byteLength(source.content), end - start);
      return source.content;
    }
    return { lookup, review, close, auditDir };
  } catch (err) {
    await close();
    throw err;
  }
}
