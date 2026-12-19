import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService, KnoloPluginError } from '../dist/index.js';

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function createServiceFixture(
  mountPolicy = policy,
  { text = 'Annual enterprise refunds apply.', maxExcerptBytes } = {}
) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-get-root-'));
  const image = createKnowledgeImageV5({
    actor: 'tools-get-root-test',
    policy: mountPolicy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { path: 'policy/refunds.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, `${JSON.stringify(mountPolicy, null, 2)}\n`);
  const service = await KnoloOpenClawService.create({
    maxExcerptBytes,
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'support',
        path: imagePath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  });
  return { root, image, service };
}

test('get reads the exact search and receipt range beyond the first page', async (t) => {
  const prefix = 'İzmir prereservations\t\t東京の図書館   ';
  const excerpt = 'Reservations\n  open now.';
  const start = Buffer.byteLength(prefix);
  const end = start + Buffer.byteLength(excerpt);
  const { service, root } = await createServiceFixture(policy, {
    text: `${prefix}${excerpt}東京`,
    maxExcerptBytes: Buffer.byteLength(excerpt) + 1,
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const caller = { agentId: 'mcp' };
  for (const query of [
    'reservations',
    '"reservations open"',
    'tram OR reservations',
    'tram reservations',
  ]) {
    const { hits } = await service.search({ query }, caller);
    assert.equal(hits.length, 1);
    const [hit] = hits;
    assert.equal(hit.excerpt, excerpt);
    assert.deepEqual([hit.start, hit.end], [start, end]);
    const page = await service.get(hit, caller);
    assert.equal(page.content, excerpt);
    const file = path.join(root, 'audit', `${hit.receiptId}.json`);
    const receipt = JSON.parse(await readFile(file, 'utf8'));
    assert.deepEqual(receipt.returned, [
      { objectId: hit.objectId, start, end },
    ]);
    await service.verifyReceipt(hit.receiptId);
  }

  const early = await service.search(
    { query: 'reservations OR İzmir' },
    caller
  );
  assert.equal(early.hits[0].start, 0);
  assert.match(early.hits[0].excerpt, /^İzmir/);
});

test('search skips a phrase whose original spacing exceeds the byte cap', async (t) => {
  const prefix = '\uFEFFPublic reading room. Open\n              daily. ';
  const { service, root } = await createServiceFixture(policy, {
    text: `${prefix}Open daily.`,
    maxExcerptBytes: 11,
  });
  t.after(() => rm(root, { recursive: true, force: true }));
  const { hits } = await service.search(
    { query: '"open daily"' },
    { agentId: 'mcp' }
  );
  assert.equal(hits[0].start, Buffer.byteLength(prefix));
  assert.equal(hits[0].excerpt, 'Open daily.');
  await service.verifyReceipt(hits[0].receiptId);
});

test('get rejects malformed stateRoot with QUERY_INVALID before checking mount equality', async () => {
  const { root, image, service } = await createServiceFixture();
  try {
    for (const badRoot of [
      'not-a-root',
      `sha256-${'A'.repeat(64)}`,
      'sha256-1234',
      null,
      undefined,
      123,
    ]) {
      await assert.rejects(
        service.get(
          {
            imageId: 'support',
            objectId: image.objects[0].id,
            stateRoot: badRoot,
          },
          { agentId: 'mcp' }
        ),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'QUERY_INVALID' &&
          error.message === 'stateRoot must be a V5 SHA-256 root.'
      );
    }

    await assert.rejects(
      service.get(
        {
          imageId: 'support',
          objectId: image.objects[0].id,
          stateRoot: `sha256-${'0'.repeat(64)}`,
        },
        { agentId: 'mcp' }
      ),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'STATE_ROOT_MISMATCH'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('get keeps blanket read deny before stateRoot validation', async () => {
  const denyPolicy = { version: 1, default: 'deny', rules: [] };
  const { root, image, service } = await createServiceFixture(denyPolicy);
  try {
    await assert.rejects(
      service.get(
        {
          imageId: 'support',
          objectId: image.objects[0].id,
          stateRoot: 'not-a-root',
        },
        { agentId: 'mcp' }
      ),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'ACCESS_DENIED'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
