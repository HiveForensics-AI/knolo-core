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

test('service cache does not cache built-ins (including prototype-stripped Error, WeakRef, FinalizationRegistry) or throw synchronously on revoked Proxies', async () => {
  let calls = 0;
  const serviceFor = createServiceCache(async (config) => {
    calls += 1;
    return { id: calls, config };
  });

  // Prime cache with an empty plain object so any exotic built-in that collapsed to "{}" would collide.
  const emptyEntry = await serviceFor({});
  assert.equal(calls, 1);

  const makeBuiltins = () => [
    ['Error', new Error('boom')],
    ['Date', new Date(0)],
    ['Map', new Map()],
    ['Set', new Set()],
    ['WeakMap', new WeakMap()],
    ['WeakSet', new WeakSet()],
    ['Promise', Promise.resolve('ok')],
    ['WeakRef', new WeakRef({})],
    ['FinalizationRegistry', new FinalizationRegistry(() => {})],
    ['RegExp', /abc/],
    ['ArrayBuffer', new ArrayBuffer(8)],
    ['Uint8Array', new Uint8Array(4)],
    ['Boolean', Object(true)],
    ['Number', Object(1)],
    ['String', Object('s')],
    ['BigInt', Object(1n)],
    ['Symbol', Object(Symbol('s'))],
  ];

  for (const stripProto of [false, true]) {
    for (const [label, target] of makeBuiltins()) {
      const candidate = stripProto
        ? Object.setPrototypeOf(target, null)
        : target;
      const before = calls;
      const topRes = await serviceFor(candidate);
      assert.equal(
        calls,
        before + 1,
        `${label} stripped=${stripProto} top-level must bypass cache`
      );
      assert.notEqual(topRes, emptyEntry);

      const nestedRes1 = await serviceFor({ nested: candidate });
      const nestedRes2 = await serviceFor({ nested: candidate });
      assert.equal(
        calls,
        before + 3,
        `${label} stripped=${stripProto} nested must bypass cache`
      );
      assert.notEqual(nestedRes1, nestedRes2);
    }
  }

  // Own Symbol.toStringTag must bypass cache without invoking getter.
  let tagReads = 0;
  const tagged = Object.create(null);
  Object.defineProperty(tagged, Symbol.toStringTag, {
    configurable: true,
    get() {
      tagReads += 1;
      return 'Object';
    },
  });
  const beforeTag = calls;
  await serviceFor(tagged);
  assert.equal(calls, beforeTag + 1);
  assert.equal(tagReads, 0);

  // Revoked Proxy (top-level and nested) must not throw synchronously and must bypass cache.
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  const beforeRevoked = calls;
  const pTop = serviceFor(revoked);
  assert.ok(pTop instanceof Promise);
  await pTop;
  const pNested = serviceFor({ bad: revoked });
  assert.ok(pNested instanceof Promise);
  await pNested;
  assert.equal(calls, beforeRevoked + 2);

  // Default service factory rejects revoked Proxy asynchronously with KnoloPluginError (not sync TypeError).
  const defaultServiceFor = createServiceCache();
  const defaultRevoked = defaultServiceFor(revoked);
  assert.ok(defaultRevoked instanceof Promise);
  await assert.rejects(defaultRevoked);

  // Legitimate null-prototype plain configs remain canonicalized and cached.
  const nullA = Object.assign(Object.create(null), {
    b: 2,
    a: 1,
  });
  const nullB = Object.assign(Object.create(null), {
    a: 1,
    b: 2,
  });
  const beforeNull = calls;
  const cachedA = await serviceFor(nullA);
  const cachedB = await serviceFor(nullB);
  assert.equal(cachedA, cachedB);
  assert.equal(calls, beforeNull + 1);
});
