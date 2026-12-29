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
      { kind: 'chunk', bytes: new Uint8Array(), meta: { path: 'empty.md' } },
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

test('get reads a whole zero-byte object at its pinned root', async (t) => {
  const { root, image, service } = await createServiceFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const empty = image.objects.find((object) => object.bytes.length === 0);
  const request = {
    imageId: 'support',
    objectId: empty.id,
    stateRoot: image.stateRoot,
  };
  const caller = { agentId: 'mcp' };
  const result = await service.get(request, caller);
  assert.equal(result.objectId, empty.id);
  assert.equal(result.stateRoot, image.stateRoot);
  assert.equal(result.content, '');
  assert.equal(result.start, 0);
  assert.equal(result.end, 0);
  await assert.rejects(
    service.get({ ...request, stateRoot: `sha256-${'0'.repeat(64)}` }, caller),
    { code: 'STATE_ROOT_MISMATCH' }
  );
});

test('get still rejects explicitly empty ranges, including at EOF', async (t) => {
  const { root, image, service } = await createServiceFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const object of image.objects) {
    const request = {
      imageId: 'support',
      objectId: object.id,
      stateRoot: image.stateRoot,
    };
    for (const bounds of [
      { start: 0, end: 0 },
      { end: 0 },
      { start: object.bytes.length },
    ]) {
      await assert.rejects(
        service.get({ ...request, ...bounds }, { agentId: 'mcp' }),
        { code: 'QUERY_INVALID' }
      );
    }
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
