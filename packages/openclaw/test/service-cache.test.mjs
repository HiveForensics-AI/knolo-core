import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloPluginError } from '../dist/index.js';
import { createServiceCache } from '../dist/service_cache.js';

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'openclaw:support-agent',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'openclaw:support-agent',
      kind: 'chunk',
    },
  ],
};

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

test('service cache evicts a rejected startup promise so later calls recover', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-openclaw-cache-'));
  try {
    const image = createKnowledgeImageV5({
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'Annual enterprise refunds are available within 30 days.'
          ),
          meta: { namespace: 'support' },
        },
      ],
    });
    const imagePath = path.join(root, 'support.v5');
    const policyPath = path.join(root, 'policy.json');
    await writeFile(policyPath, JSON.stringify(policy));
    const config = {
      mounts: [
        {
          id: 'support-policy',
          path: imagePath,
          sha256: hash(image.bytes),
          stateRoot: image.stateRoot,
          policyPath,
          agents: ['support-agent'],
          principal: 'openclaw:support-agent',
        },
      ],
      auditDir: path.join(root, 'audit'),
    };

    const serviceFor = createServiceCache();

    // First call fails while the image file is transiently absent.
    await assert.rejects(
      serviceFor(config),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_UNAVAILABLE'
    );

    // Restoring the image lets the next call succeed instead of replaying the rejected promise.
    await writeFile(imagePath, image.bytes);
    const first = await serviceFor(config);
    const second = await serviceFor(config);
    assert.equal(first, second);
    const result = await first.search(
      { query: 'enterprise refunds' },
      { agentId: 'support-agent', runId: 'run-1', sessionId: 'session-1' }
    );
    assert.equal(result.hits.length, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('the service cache keys equal configurations that differ only in key order as one service', async () => {
  const created = [];
  const serviceFor = createServiceCache(async (config) => {
    created.push(config);
    return { config };
  });
  const mount = {
    id: 'support-policy',
    path: '/images/support.v5',
    sha256: 'a'.repeat(64),
    stateRoot: `sha256-${'b'.repeat(64)}`,
    policyPath: '/images/policy.json',
    agents: ['support-agent'],
    principal: 'openclaw:support-agent',
  };

  const first = await serviceFor({ mounts: [mount], auditDir: '/audit' });
  const reordered = await serviceFor({
    auditDir: '/audit',
    mounts: [
      {
        principal: mount.principal,
        agents: mount.agents,
        policyPath: mount.policyPath,
        stateRoot: mount.stateRoot,
        sha256: mount.sha256,
        path: mount.path,
        id: mount.id,
      },
    ],
  });
  assert.equal(created.length, 1);
  assert.equal(reordered, first);

  const otherAudit = await serviceFor({ mounts: [mount], auditDir: '/audit-2' });
  assert.equal(created.length, 2);
  assert.notEqual(otherAudit, first);

  const otherAgents = await serviceFor({
    mounts: [{ ...mount, agents: ['other-agent'] }],
    auditDir: '/audit',
  });
  assert.equal(created.length, 3);
  assert.notEqual(otherAgents, first);

  const ordered = await serviceFor({
    mounts: [{ ...mount, agents: ['a', 'b'] }],
    auditDir: '/audit-3',
  });
  const reversed = await serviceFor({
    mounts: [{ ...mount, agents: ['b', 'a'] }],
    auditDir: '/audit-3',
  });
  assert.notEqual(reversed, ordered);
});
