import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs, { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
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

test('verify reads a shared image once per call and checks each alias policy', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-verify-aliases-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const image = createKnowledgeImageV5({
    actor: 'visibility-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Public guide'),
        meta: { path: 'guide.md' },
      },
    ],
  });
  const guide = {
    id: 'guide',
    path: path.join(root, 'guide.v5'),
    sha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    policyPath: path.join(root, 'policy.json'),
    agents: ['reader'],
    principal: 'box:reader',
  };
  const copy = { ...guide, id: 'copy', path: path.join(root, 'copy.v5') };
  const otherPolicy = path.join(root, 'other.json');
  await writeFile(guide.path, image.bytes);
  await writeFile(copy.path, image.bytes);
  await writeFile(guide.policyPath, JSON.stringify(policy));
  await writeFile(otherPolicy, JSON.stringify(policy));
  const mounts = [
    guide,
    copy,
    { ...guide, id: 'reference', policyPath: otherPolicy },
    { ...guide, id: 'handbook' },
  ];
  const service = await KnoloOpenClawService.create({
    auditDir: path.join(root, 'audit'),
    mounts,
  });
  const caller = { agentId: 'reader' };
  const reader = t.mock.method(fs, 'readFile');
  syncBuiltinESMExports();
  try {
    const rows = await service.verify(undefined, caller);
    assert.deepEqual(
      rows,
      mounts.map(({ id }) => ({
        imageId: id,
        byteSha256: guide.sha256,
        stateRoot: image.stateRoot,
        commitDigest: image.commitDigest,
        valid: true,
      }))
    );
    const reads = (file) =>
      reader.mock.calls.filter((call) => call.arguments[0] === file).length;
    assert.equal(reads(guide.path), 1);
    assert.equal(reads(copy.path), 1);
    assert.equal(reads(guide.policyPath), 2); // Once for the guide, once for the copy.
    assert.equal(reads(otherPolicy), 1);
  } finally {
    reader.mock.restore();
    syncBuiltinESMExports();
  }

  await writeFile(otherPolicy, JSON.stringify({ ...policy, rules: [] }));
  await assert.rejects(service.verify(undefined, caller), {
    code: 'IMAGE_INVALID',
    message: /Policy for image reference is invalid/,
  });
  await writeFile(otherPolicy, JSON.stringify(policy));
  await writeFile(copy.path, 'changed copy');
  await assert.rejects(service.verify(undefined, caller), {
    code: 'IMAGE_INVALID',
    message: /Image copy does not match its SHA-256 pin/,
  });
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
