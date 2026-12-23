import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService, KnoloPluginError } from '../dist/index.js';

// Read access is granted for kind "chunk" only. The "memory" object in
// the same image must never be returned by get().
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

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-tools-get-snap-'));
  const image = createKnowledgeImageV5({
    actor: 'tools-get-snapshot-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Public refunds text.'),
        meta: { path: 'policy/refunds.md' },
      },
      {
        kind: 'memory',
        bytes: new TextEncoder().encode('Secret canary text.'),
        meta: { path: 'memory/private.md' },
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
        sha256: sha256(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  });
  const allowed = image.objects.find((object) => object.kind === 'chunk');
  const denied = image.objects.find((object) => object.kind === 'memory');
  return { root, image, service, allowed, denied };
}

test('get authorizes and returns the same object when objectId is a changing getter', async () => {
  const { root, image, service, allowed, denied } = await fixture();
  try {
    // A direct read of the denied object is refused.
    await assert.rejects(
      service.get(
        {
          imageId: 'support',
          objectId: denied.id,
          stateRoot: image.stateRoot,
        },
        { agentId: 'mcp' }
      ),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'ACCESS_DENIED'
    );

    // A getter that first reports the allowed object and then the denied
    // one must not smuggle the denied object past the policy check: get()
    // snapshots the request fields once, so every later read agrees.
    let reads = 0;
    const request = { imageId: 'support', stateRoot: image.stateRoot };
    Object.defineProperty(request, 'objectId', {
      get() {
        reads += 1;
        return reads <= 1 ? allowed.id : denied.id;
      },
    });
    const result = await service.get(request, { agentId: 'mcp' });
    assert.equal(result.objectId, allowed.id);
    assert.match(result.content, /Public refunds text\./);
    assert.doesNotMatch(result.content, /Secret canary/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('get rejects a non-object request and a non-string objectId', async () => {
  const { root, image, service } = await fixture();
  try {
    await assert.rejects(
      service.get(null, { agentId: 'mcp' }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
    await assert.rejects(
      service.get([], { agentId: 'mcp' }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
    // Array.isArray throws a raw TypeError on a revoked Proxy; the guard
    // must still report QUERY_INVALID, not leak the TypeError.
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    await assert.rejects(
      service.get(proxy, { agentId: 'mcp' }),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
    );
    for (const badObjectId of [undefined, null, 123, '']) {
      await assert.rejects(
        service.get(
          {
            imageId: 'support',
            objectId: badObjectId,
            stateRoot: image.stateRoot,
          },
          { agentId: 'mcp' }
        ),
        (error) =>
          error instanceof KnoloPluginError && error.code === 'QUERY_INVALID'
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
