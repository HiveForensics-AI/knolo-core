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

test('service cache canonicalizes key order and rejects unserializable configs asynchronously', async () => {
  let calls = 0;
  const serviceFor = createServiceCache(async (config) => {
    calls += 1;
    return { id: calls, config };
  });

  const first = await serviceFor({
    auditDir: '/tmp/audit',
    mounts: [{ id: 'a', path: '/tmp/a.v5' }],
  });
  const second = await serviceFor({
    mounts: [{ path: '/tmp/a.v5', id: 'a' }],
    auditDir: '/tmp/audit',
    extra: undefined,
  });
  assert.equal(first, second);
  assert.equal(calls, 1);

  const defaultServiceFor = createServiceCache();
  const circular = {};
  circular.self = circular;
  const circularPromise = defaultServiceFor(circular);
  assert.ok(circularPromise instanceof Promise);
  await assert.rejects(
    circularPromise,
    (error) => error instanceof KnoloPluginError
  );

  let syncThrows = 0;
  const recovering = createServiceCache((config) => {
    syncThrows += 1;
    if (syncThrows === 1) {
      throw new Error('sync boom');
    }
    return Promise.resolve({ recovered: true, config });
  });
  const failed = recovering({ auditDir: '/tmp/sync', mounts: [] });
  assert.ok(failed instanceof Promise);
  await assert.rejects(failed, /sync boom/);
  const recovered = await recovering({ auditDir: '/tmp/sync', mounts: [] });
  assert.equal(recovered.recovered, true);
});
