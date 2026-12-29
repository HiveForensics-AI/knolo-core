import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
      principal: 'box:reader',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'box:reader',
      kind: 'chunk',
    },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function mixedAudienceFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-visibility-'));
  const auditDir = path.join(root, 'audit');
  await mkdir(auditDir, { recursive: true });
  const policyPath = path.join(root, 'policy.json');
  await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);

  const sharedImage = createKnowledgeImageV5({
    actor: 'visibility-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Shared runbook notes explain annual refunds within 30 days.'
        ),
        meta: { scope: 'skills', path: 'skills/refund/SKILL.md' },
      },
    ],
  });
  const privateImage = createKnowledgeImageV5({
    actor: 'visibility-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Private memory mentions secret-only-canary and annual refunds.'
        ),
        meta: { scope: 'memory', path: 'memory/topics/private.md' },
      },
    ],
  });

  const sharedPath = path.join(root, 'shared.v5');
  const privatePath = path.join(root, 'private-memory.v5');
  await writeFile(sharedPath, sharedImage.bytes);
  await writeFile(privatePath, privateImage.bytes);

  const service = await KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        id: 'shared-skills',
        path: sharedPath,
        sha256: sha256(sharedImage.bytes),
        stateRoot: sharedImage.stateRoot,
        policyPath,
        agents: ['owner', 'helper'],
        principal: 'box:reader',
      },
      {
        id: 'private-memory',
        path: privatePath,
        sha256: sha256(privateImage.bytes),
        stateRoot: privateImage.stateRoot,
        policyPath,
        agents: ['owner'],
        principal: 'box:reader',
      },
    ],
  });

  return { root, service, sharedImage, privateImage };
}

test('omitted imageIds scopes status, verify, and search to caller-visible mounts', async () => {
  const { root, service, sharedImage, privateImage } =
    await mixedAudienceFixture();
  try {
    const helper = { agentId: 'helper' };
    const owner = { agentId: 'owner' };

    // Helper only sees shared-skills, never private-memory.
    const helperStatus = service.status(helper);
    assert.deepEqual(
      helperStatus.map((row) => row.imageId),
      ['shared-skills']
    );

    const helperFreshStatus = await service.statusWithFreshness(helper);
    assert.deepEqual(
      helperFreshStatus.map((row) => row.imageId),
      ['shared-skills']
    );

    const helperVerify = await service.verify(undefined, helper);
    assert.deepEqual(
      helperVerify.map((row) => row.imageId),
      ['shared-skills']
    );
    assert.equal(helperVerify[0].stateRoot, sharedImage.stateRoot);

    // Search without imageIds only searches shared-skills and never leaks private hits.
    const sharedHit = await service.search({ query: 'refunds' }, helper);
    assert.deepEqual(
      sharedHit.receipts.map((item) => item.imageId),
      ['shared-skills']
    );
    assert.equal(sharedHit.hits.length, 1);
    assert.equal(sharedHit.hits[0].imageId, 'shared-skills');

    const privateOnly = await service.search(
      { query: 'secret-only-canary' },
      helper
    );
    assert.deepEqual(
      privateOnly.receipts.map((item) => item.imageId),
      ['shared-skills']
    );
    assert.equal(privateOnly.hits.length, 0);

    // Owner still sees and queries both mounts.
    const ownerStatus = service.status(owner);
    assert.deepEqual(
      ownerStatus.map((row) => row.imageId),
      ['shared-skills', 'private-memory']
    );
    const ownerHit = await service.search(
      { query: 'secret-only-canary' },
      owner
    );
    assert.equal(ownerHit.hits.length, 1);
    assert.equal(ownerHit.hits[0].imageId, 'private-memory');

    // Explicit requests for an unauthorized mount still fail closed.
    await assert.rejects(
      () =>
        service.search(
          { query: 'refunds', imageIds: ['private-memory'] },
          helper
        ),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'ACCESS_DENIED'
    );
    await assert.rejects(
      () =>
        service.search(
          { query: 'refunds', imageIds: ['shared-skills', 'private-memory'] },
          helper
        ),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'ACCESS_DENIED'
    );
    await assert.rejects(
      () => service.search({ query: 'refunds', imageIds: [] }, helper),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
    await assert.rejects(
      () => service.verify('private-memory', helper),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'ACCESS_DENIED'
    );
    await assert.rejects(
      () =>
        service.get(
          {
            imageId: 'private-memory',
            objectId: privateImage.objects[0].id,
            stateRoot: privateImage.stateRoot,
          },
          helper
        ),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'ACCESS_DENIED'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('search receipt summaries count hits separately for each image, including misses', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-counts-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const auditDir = path.join(root, 'audit');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));
  const mounts = [];
  for (const [id, texts] of [
    ['public-guides', ['Setup runbook', 'Update runbook']],
    ['public-examples', ['Example runbook']],
    ['public-news', ['Release notes']],
  ]) {
    const image = createKnowledgeImageV5({
      actor: 'visibility-test',
      policy,
      objects: texts.map((text, index) => ({
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { scope: 'public', path: `${id}/${index}.md` },
      })),
    });
    const imagePath = path.join(root, `${id}.v5`);
    await writeFile(imagePath, image.bytes);
    mounts.push({
      id,
      path: imagePath,
      sha256: sha256(image.bytes),
      stateRoot: image.stateRoot,
      policyPath,
      agents: ['reader'],
      principal: 'box:reader',
    });
  }
  const service = await KnoloOpenClawService.create({ auditDir, mounts });
  const { hits, receipts } = await service.search(
    { query: 'runbook', limit: 2 },
    { agentId: 'reader' }
  );
  assert.deepEqual(
    receipts.map(({ imageId, hitCount }) => [imageId, hitCount]),
    [
      ['public-guides', 2],
      ['public-examples', 1],
      ['public-news', 0],
    ]
  );
  for (const { imageId, hitCount, receiptId } of receipts) {
    assert.equal(
      hitCount,
      hits.filter((hit) => hit.imageId === imageId).length
    );
    const file = path.join(auditDir, `${receiptId}.json`);
    const stored = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(stored.imageId, imageId);
    assert.equal(stored.hitCount, hitCount);
    await service.verifyReceipt(receiptId);
  }
});

test('a caller with zero visible mounts fails closed without revealing mount IDs', async () => {
  const { root, service } = await mixedAudienceFixture();
  try {
    const outsider = { agentId: 'outsider' };
    assert.throws(
      () => service.status(outsider),
      (error) => {
        assert.equal(error instanceof KnoloPluginError, true);
        assert.equal(error.code, 'ACCESS_DENIED');
        assert.equal(error.message.includes('shared-skills'), false);
        assert.equal(error.message.includes('private-memory'), false);
        return true;
      }
    );
    await assert.rejects(
      () => service.verify(undefined, outsider),
      (error) => {
        assert.equal(error instanceof KnoloPluginError, true);
        assert.equal(error.code, 'ACCESS_DENIED');
        assert.equal(error.message.includes('private-memory'), false);
        return true;
      }
    );
    await assert.rejects(
      () => service.search({ query: 'refunds' }, outsider),
      (error) => {
        assert.equal(error instanceof KnoloPluginError, true);
        assert.equal(error.code, 'ACCESS_DENIED');
        assert.equal(error.message.includes('private-memory'), false);
        return true;
      }
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
