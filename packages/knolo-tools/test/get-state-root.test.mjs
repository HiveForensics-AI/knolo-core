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

async function createServiceFixture(
  mountPolicy = policy,
  maxExcerptBytes = 1600
) {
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

test('get continuation stops at the requested end inside a longer object', async (t) => {
  const { root, image, service } = await createServiceFixture(policy, 5);
  t.after(() => rm(root, { recursive: true, force: true }));
  const request = {
    imageId: 'support',
    objectId: image.objects[0].id,
    stateRoot: image.stateRoot,
    start: 1,
    end: 11,
  };
  const caller = { agentId: 'mcp' };
  const first = await service.get(request, caller);
  assert.equal(first.nextStart, 6);
  const last = await service.get(
    { ...request, start: first.nextStart },
    caller
  );
  assert.equal(last.end, request.end);
  assert.equal(last.nextStart, null);
  assert.equal(first.content + last.content, 'nnual ente');
  const open = await service.get(
    { ...request, end: undefined, start: 6 },
    caller
  );
  assert.equal(open.nextStart, 11);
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

test('get uses the same requested end for the excerpt and continuation', async (t) => {
  const { root, image, service } = await createServiceFixture(policy, 5);
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const end of [5, 6]) {
    let reads = 0;
    const page = await service.get(
      {
        imageId: 'support',
        objectId: image.objects[0].id,
        stateRoot: image.stateRoot,
        start: 0,
        get end() {
          reads++;
          return reads === 1 ? end : 11 - end;
        },
      },
      { agentId: 'mcp' }
    );
    assert.equal(page.end, 5);
    assert.equal(page.nextStart, end === 5 ? null : 5);
    assert.equal(reads, 1);
  }
});
