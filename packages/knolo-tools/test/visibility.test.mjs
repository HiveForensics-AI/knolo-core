import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5, knowledgePolicyRootV5 } from '@knolo/core';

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

  const config = {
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
  };
  const service = await KnoloOpenClawService.create(config);

  return { root, config, service, sharedImage, privateImage };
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

test('verify reports the checked policy root and rejects a changed policy file', async () => {
  const { root, service } = await mixedAudienceFixture();
  try {
    const helper = { agentId: 'helper' };
    const expected = knowledgePolicyRootV5(policy);
    for (const imageId of [undefined, 'shared-skills']) {
      const rows = await service.verify(imageId, helper);
      assert.deepEqual(
        rows.map((row) => [row.imageId, row.policyRoot]),
        [['shared-skills', expected]]
      );
      assert.doesNotMatch(JSON.stringify(rows), /box:reader|policy\.json/);
    }

    await writeFile(
      path.join(root, 'policy.json'),
      JSON.stringify({ ...policy, rules: [] })
    );
    await assert.rejects(service.verify('shared-skills', helper), {
      code: 'IMAGE_INVALID',
      message: /policy root does not match/,
    });
  } finally {
    await rm(root, { recursive: true, force: true });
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

test('reload keeps an unchanged image and still checks every pin', async () => {
  const { root, config, service, privateImage } = await mixedAudienceFixture();
  const [sharedMount, privateMount] = config.mounts;
  const mounted = (id) =>
    service.readAuthorizedMount(id, { agentId: 'owner' }).image;
  const rejectsReload = (change, message) =>
    assert.rejects(
      service.reload({
        ...config,
        mounts: [sharedMount, { ...privateMount, ...change }],
      }),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        message.test(error.message)
    );
  try {
    const shared = mounted('shared-skills');
    const memory = mounted('private-memory');

    const rebuilt = createKnowledgeImageV5({
      actor: 'visibility-test',
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode('Annual refunds take 14 days.'),
          meta: { scope: 'skills', path: 'skills/refund/SKILL.md' },
        },
      ],
    });
    await writeFile(sharedMount.path, rebuilt.bytes);
    sharedMount.sha256 = sha256(rebuilt.bytes);
    sharedMount.stateRoot = rebuilt.stateRoot;
    await service.reload(config);
    assert.notEqual(mounted('shared-skills'), shared);
    assert.equal(mounted('shared-skills').stateRoot, rebuilt.stateRoot);
    assert.equal(mounted('private-memory'), memory);

    await rejectsReload({ sha256: '0'.repeat(64) }, /SHA-256 pin/);
    await rejectsReload(
      { stateRoot: `sha256-${'0'.repeat(64)}` },
      /state-root pin/
    );

    // A pin that names damaged bytes does not replace the image verification.
    const damaged = Uint8Array.from(privateImage.bytes);
    damaged[damaged.length - 1] ^= 1;
    await writeFile(privateMount.path, damaged);
    await rejectsReload({ sha256: sha256(damaged) }, /failed V5 verification/);
    assert.equal(mounted('private-memory'), memory);

    // Bytes that changed in memory are not kept.
    await writeFile(privateMount.path, privateImage.bytes);
    memory.bytes[memory.bytes.length - 1] ^= 1;
    await service.reload(config);
    assert.notEqual(mounted('private-memory'), memory);
    assert.deepEqual(mounted('private-memory').bytes, privateImage.bytes);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
