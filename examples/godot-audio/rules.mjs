import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';
import { createKnoloMcp } from '@knolo/mcp';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';

// Review changes to the cards or policy before replacing either trusted pin.
const pin = {
  sha256: '2200be6dc2ef5d34fcb659d566f39bef754fcecd417c6e06aeded81d6da18399',
  stateRoot:
    'sha256-ac0bb4406f9872783a55cf00f7d8f18ee9254043b13fd8c27cc56c9154d0eb16',
};
const principal = 'godot:reader';
const imageId = 'mono';
const policy = {
  version: 1,
  default: 'deny',
  rules: [{ effect: 'allow', action: 'query', principal, kind: 'chunk' }],
};

async function lookup(root, role) {
  const cards = JSON.parse(
    await readFile(new URL('./rules.json', import.meta.url), 'utf8')
  );
  const image = createKnowledgeImageV5({
    policy,
    objects: cards.map((card) => ({
      kind: 'chunk',
      bytes: Buffer.from(JSON.stringify(card)),
      meta: { path: card.role + '.json' },
    })),
  });
  const mount = {
    id: imageId,
    ...pin,
    path: path.join(root, 'rules.v5'),
    policyPath: path.join(root, 'policy.json'),
    agents: ['godot'],
    principal,
  };
  await writeFile(mount.path, image.bytes);
  await writeFile(mount.policyPath, JSON.stringify(policy));
  const auditDir = path.join(root, 'audit');
  const { server, service } = await createKnoloMcp({
    agentId: 'godot',
    auditDir,
    mounts: [mount],
  });
  const client = new Client({ name: 'godot-cue', version: '1.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  async function call(name, args) {
    const result = await client.callTool({ name, arguments: args });
    assert(!result.isError && result.structuredContent, name + ' failed');
    return result.structuredContent;
  }
  try {
    await Promise.all([client.connect(a), server.connect(b)]);
    const { results } = await call('knolo_verify', { imageId });
    assert.equal(results.length, 1);
    const [verified] = results;
    assert(verified.valid && verified.imageId === imageId);
    assert.equal(verified.byteSha256, pin.sha256);
    assert.equal(verified.stateRoot, pin.stateRoot);

    const { hits } = await call('knolo_search', {
      imageIds: [imageId],
      query: role,
    });
    assert.equal(hits.length, 1);
    const [hit] = hits;
    await service.verifyReceipt(hit.receiptId);

    // A valid search for a different role cannot authorize this decision.
    const record = JSON.parse(
      await readFile(path.join(auditDir, hit.receiptId + '.json'), 'utf8')
    );
    const object = image.objects.find((item) => item.id === hit.objectId);
    assert.equal(hit.imageId, imageId);
    assert.equal(record.imageId, imageId);
    assert.equal(record.query, role);
    assert.equal(record.receiptId, hit.receiptId);
    assert.deepEqual(record.returned, [
      { objectId: object.id, start: 0, end: object.bytes.length },
    ]);
    assert.equal(hit.stateRoot, pin.stateRoot);
    assert.equal(hit.match, 'all');
    assert.equal(hit.excerpt, Buffer.from(object.bytes).toString('utf8'));
    const rule = JSON.parse(hit.excerpt);
    assert.equal(rule.role, role);
    return {
      rule,
      ...pin,
      objectId: object.id,
      receiptId: hit.receiptId,
      lookup: {
        query: record.query,
        recordDigest: record.recordDigest,
        planRoot: record.queryResult.planRoot,
        resultRoot: record.queryResult.resultRoot,
        start: record.returned[0].start,
        end: record.returned[0].end,
      },
    };
  } finally {
    await client.close();
    await server.close();
  }
}

const root = await mkdtemp(path.join(tmpdir(), 'knolo-godot-'));
try {
  console.log(JSON.stringify(await lookup(root, process.argv[2])));
} finally {
  await rm(root, { recursive: true, force: true });
}
