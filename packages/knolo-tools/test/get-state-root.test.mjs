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

async function createServiceFixture(mountPolicy = policy) {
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
  const service = await KnoloOpenClawService.create({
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

test('get rejects malformed objectId values with QUERY_INVALID', async () => {
  const { root, image, service } = await createServiceFixture();
  try {
    for (const objectId of [null, undefined, 123, '']) {
      await assert.rejects(
        service.get(
          {
            imageId: 'support',
            objectId,
            stateRoot: image.stateRoot,
          },
          { agentId: 'mcp' }
        ),
        (error) =>
          error instanceof KnoloPluginError &&
          error.code === 'QUERY_INVALID' &&
          error.message === 'objectId must be a non-empty string.'
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('get requires an exact object ID even when EQL normalizes the literal', async () => {
  const { root, image, service } = await createServiceFixture();
  try {
    const id = image.objects[0].id;
    const get = (objectId) =>
      service.get(
        { imageId: 'support', objectId, stateRoot: image.stateRoot },
        { agentId: 'mcp' }
      );
    for (const objectId of [id.toUpperCase(), ` ${id} `, 'missing']) {
      await assert.rejects(
        get(objectId),
        (error) => error instanceof KnoloPluginError && error.code === 'NOT_FOUND'
      );
    }
    assert.equal((await get(id)).objectId, id);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('get keeps blanket read deny before objectId and stateRoot validation', async () => {
  const denyPolicy = { version: 1, default: 'deny', rules: [] };
  const { root, image, service } = await createServiceFixture(denyPolicy);
  try {
    for (const request of [
      { objectId: image.objects[0].id, stateRoot: 'not-a-root' },
      { objectId: null, stateRoot: image.stateRoot },
    ]) {
      await assert.rejects(
        service.get({ imageId: 'support', ...request }, { agentId: 'mcp' }),
        (error) =>
          error instanceof KnoloPluginError && error.code === 'ACCESS_DENIED'
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
