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
    { effect: 'allow', action: 'query', principal: 'mcp:reader', kind: 'chunk' },
    { effect: 'allow', action: 'read', principal: 'mcp:reader', kind: 'chunk' },
  ],
};

async function createServiceFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-image-id-'));
  const image = createKnowledgeImageV5({
    actor: 'tools-image-id-test',
    policy,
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
  await writeFile(policyPath, `${JSON.stringify(policy, null, 2)}\n`);
  const service = await KnoloOpenClawService.create({
    auditDir: path.join(root, 'audit'),
    mounts: [
      {
        id: 'support',
        path: imagePath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  });
  return { root, image, service };
}

const caller = { agentId: 'mcp' };
const INVALID = (error) =>
  error instanceof KnoloPluginError &&
  error.code === 'QUERY_INVALID' &&
  error.message === 'Image ID must be a safe identifier.';

test('search reports an image id that is not a safe identifier as QUERY_INVALID', async () => {
  const { root, service } = await createServiceFixture();
  try {
    assert.equal((await service.search({ query: 'refunds' }, caller)).hits.length, 1);
    for (const imageIds of [[5], [null], ['.'], ['a/b'], ['\ud800']]) {
      await assert.rejects(service.search({ query: 'refunds', imageIds }, caller), INVALID, String(imageIds));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('get reports an image id that is not a safe identifier as QUERY_INVALID', async () => {
  const { root, image, service } = await createServiceFixture();
  try {
    for (const imageId of [5, '.', 'a/b']) {
      await assert.rejects(
        service.get({ imageId, objectId: image.objects[0].id, stateRoot: image.stateRoot }, caller),
        INVALID,
        String(imageId)
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
