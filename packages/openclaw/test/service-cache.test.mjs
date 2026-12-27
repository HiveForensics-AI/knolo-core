import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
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

test('service cache snapshots config once (no TOCTOU), canonicalizes key order, and isolates mutations', async () => {
  let calls = 0;
  let auditDirReads = 0;
  const serviceFor = createServiceCache(async (cfg) => {
    calls += 1;
    // Mutating the passed config inside create must not affect later lookups.
    cfg.auditDir = '/mutated-inside-create';
    return { id: calls, cfg };
  });

  const configWithGetter = {
    mounts: [{ id: 'a', agents: ['x'] }],
    get auditDir() {
      auditDirReads += 1;
      return auditDirReads === 1 ? '/audit-a' : '/audit-poisoned';
    },
    maxHits: undefined,
  };

  const s1 = await serviceFor(configWithGetter);
  assert.equal(auditDirReads, 1);
  assert.equal(calls, 1);

  // Same logical config with different key order and omitted undefined field reuses the cached entry.
  const equivalentConfig = {
    auditDir: '/audit-a',
    mounts: [{ agents: ['x'], id: 'a' }],
  };
  const s2 = await serviceFor(equivalentConfig);
  assert.equal(s1, s2);
  assert.equal(calls, 1);
});

test('service cache rejects undefined, exotic built-ins, toJSON, __proto__, cycles, sparse arrays, and non-finite numbers', async () => {
  let calls = 0;
  const serviceFor = createServiceCache(async () => {
    calls += 1;
    return {};
  });

  const circular = { mounts: [] };
  circular.self = circular;

  const sparse = [];
  sparse[1] = 'x';

  const arrayWithProp = ['a'];
  arrayWithProp.extra = 'bad';

  const crossRealmDate = vm.runInNewContext('new Date()');
  const protoStrippedMap = new Map();
  Object.setPrototypeOf(protoStrippedMap, null);

  const revoked = Proxy.revocable({ mounts: [] }, {});
  revoked.revoke();

  const throwingTrap = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('trap boom');
      },
    }
  );

  const throwingGetter = {
    mounts: [],
    get auditDir() {
      throw new Error('getter boom');
    },
  };

  const badInputs = [
    undefined,
    null,
    'not-an-object',
    ['array-root'],
    new Map(),
    crossRealmDate,
    protoStrippedMap,
    new Proxy({ mounts: [] }, {}),
    revoked.proxy,
    throwingTrap,
    throwingGetter,
    circular,
    { auditDir: '/tmp', toJSON: () => ({ auditDir: '/spoofed' }) },
    JSON.parse('{"auditDir":"/tmp","__proto__":{"polluted":true}}'),
    { auditDir: '/tmp', count: BigInt(1) },
    { auditDir: '/tmp', maxHits: Number.NaN },
    { auditDir: '/tmp', mounts: sparse },
    { auditDir: '/tmp', mounts: arrayWithProp },
    { auditDir: '/tmp', [Symbol('secret')]: true },
  ];

  for (const bad of badInputs) {
    await assert.rejects(
      serviceFor(bad),
      (error) =>
        error instanceof KnoloPluginError && error.code === 'IMAGE_INVALID'
    );
  }
  assert.equal(calls, 0);
});
