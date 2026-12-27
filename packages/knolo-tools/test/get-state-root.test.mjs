import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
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

async function createServiceFixture(mountPolicy = policy, agents = ['mcp']) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-get-root-'));
  const image = createKnowledgeImageV5({
    actor: 'tools-get-root-test',
    policy: mountPolicy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Annual enterprise refunds apply.'),
        meta: { path: 'policy/refunds.md' },
      },
    ],
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, `${JSON.stringify(mountPolicy, null, 2)}\n`);
  const config = {
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'support',
        path: imagePath,
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents,
        principal: 'mcp:reader',
      },
    ],
  };
  const service = await KnoloOpenClawService.create(config);
  return { root, image, service, config };
}

test('explicit and implicit mount access agree for a large audience', async (t) => {
  const agents = Array.from({ length: 4096 }, (_, i) => `reader-${i}`);
  const { root, service, image } = await createServiceFixture(policy, agents);
  t.after(() => rm(root, { recursive: true, force: true }));

  for (const agentId of [agents[0], agents[2048], agents.at(-1)]) {
    const caller = { agentId };
    const mount = service.readAuthorizedMount('support', caller);
    assert.equal(mount.stateRoot, image.stateRoot);
    assert.deepEqual(
      service.status(caller).map((row) => row.imageId),
      ['support']
    );
  }
  const outsider = { agentId: 'reader-4096' };
  assert.throws(() => service.readAuthorizedMount('support', outsider), {
    code: 'ACCESS_DENIED',
  });
  assert.throws(() => service.status(outsider), { code: 'ACCESS_DENIED' });
});

test('mount audiences change only when reload receives a valid configuration', async (t) => {
  const agents = ['reader', 'reader'];
  const { root, service, config } = await createServiceFixture(policy, agents);
  t.after(() => rm(root, { recursive: true, force: true }));
  const original = { agentId: 'reader' };
  const replacement = { agentId: 'replacement' };
  assert.deepEqual(config.mounts[0].agents, ['reader', 'reader']);
  agents.splice(0, agents.length, replacement.agentId);
  await service.reload();
  assert.throws(() => service.status(replacement), { code: 'ACCESS_DENIED' });

  await assert.rejects(
    service.reload({
      ...config,
      mounts: [{ ...config.mounts[0], agents: new Set(agents) }],
    }),
    {
      code: 'IMAGE_INVALID',
      message: 'Knolo mount support must allow at least one agent.',
    }
  );
  assert.equal(service.readAuthorizedMount('support', original).id, 'support');

  await service.reload(config);
  assert.equal(service.status(replacement)[0].imageId, 'support');
  assert.throws(() => service.readAuthorizedMount('support', original), {
    code: 'ACCESS_DENIED',
  });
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
