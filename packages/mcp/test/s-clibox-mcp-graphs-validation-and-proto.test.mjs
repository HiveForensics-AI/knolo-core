import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { pinConfiguredGraphs } from '../dist/graphs.js';

const mockService = {
  readAuthorizedMount() {
    return { image: {} };
  },
};

test('pinConfiguredGraphs rejects malformed config, service, mounts, agentId, agents, and kar fields', async () => {
  await assert.rejects(
    () => pinConfiguredGraphs(null, mockService),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /plain object/.test(err.message)
  );
  await assert.rejects(
    () => pinConfiguredGraphs(new Date(), mockService),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /plain object/.test(err.message)
  );
  await assert.rejects(
    () => pinConfiguredGraphs({ agentId: 'mcp', mounts: 'bad' }, mockService),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /mounts must be an array/.test(err.message)
  );
  await assert.rejects(
    () => pinConfiguredGraphs({ agentId: 'mcp', mounts: [] }, {}),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /readAuthorizedMount/.test(err.message)
  );
  await assert.rejects(
    () => pinConfiguredGraphs({ agentId: 'mcp\0bad', mounts: [] }, mockService),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /agentId/.test(err.message)
  );

  const sparse = new Array(1);
  await assert.rejects(
    () => pinConfiguredGraphs({ agentId: 'mcp', mounts: sparse }, mockService),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /sparse/.test(err.message)
  );

  // Falsy non-undefined kar values and non-array agents must fail closed rather than silently skipping.
  for (const falsyKar of [null, false, 0, '']) {
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'mcp',
            mounts: [{ id: 'm1', agents: ['mcp'], kar: falsyKar }],
          },
          mockService
        ),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /plain object/.test(err.message)
    );
  }
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'mcp',
          mounts: [
            {
              id: 'm1',
              agents: 'mcp',
              kar: { graphPath: '/tmp/g.json', graphSha256: 'a'.repeat(64) },
            },
          ],
        },
        mockService
      ),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /agents must be an array/.test(err.message)
  );

  // Throwing getters in config/mount/kar must fail closed with IMAGE_INVALID.
  const throwingConfig = {
    agentId: 'mcp',
    get mounts() {
      throw new TypeError('mounts-getter-boom');
    },
  };
  await assert.rejects(
    () => pinConfiguredGraphs(throwingConfig, mockService),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /could not be read/.test(err.message)
  );

  const throwingMountsProxy = new Proxy([{}], {
    get(_target, prop) {
      if (prop === 'length') return 1;
      throw new TypeError('mount-elem-boom');
    },
    getOwnPropertyDescriptor() {
      throw new TypeError('mount-desc-boom');
    },
  });
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        { agentId: 'mcp', mounts: throwingMountsProxy },
        mockService
      ),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /mounts could not be read/.test(err.message)
  );

  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'mcp',
          mounts: [
            {
              id: 'm1',
              agents: ['mcp'],
              kar: { graphPath: 'bad\0path.json', graphSha256: 'a'.repeat(64) },
            },
          ],
        },
        mockService
      ),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /graphPath/.test(err.message)
  );
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'mcp',
          mounts: [
            {
              id: 'm1',
              agents: ['mcp'],
              kar: { graphPath: '/tmp/graph.json', graphSha256: 'not-hex' },
            },
          ],
        },
        mockService
      ),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /64 lowercase hex/.test(err.message)
  );
});

test('pinConfiguredGraphs rejects own __proto__ keys in graph JSON, duplicate KAR mount ids, and service read throws', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-mcp-graphs-test-'));
  try {
    const protoGraphPath = path.join(dir, 'proto.json');
    const protoJson = '{"version":1,"__proto__":{"polluted":true}}';
    writeFileSync(protoGraphPath, protoJson, 'utf8');
    const protoSha = createHash('sha256')
      .update(protoJson, 'utf8')
      .digest('hex');

    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'mcp',
            mounts: [
              {
                id: 'm-proto',
                agents: ['mcp'],
                kar: { graphPath: protoGraphPath, graphSha256: protoSha },
              },
            ],
          },
          mockService
        ),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /__proto__/.test(err.message)
    );

    const nestedProtoPath = path.join(dir, 'nested-proto.json');
    const nestedJson = '{"nodes":[{"meta":{"__proto__":{"x":1}}}]}';
    writeFileSync(nestedProtoPath, nestedJson, 'utf8');
    const nestedSha = createHash('sha256')
      .update(nestedJson, 'utf8')
      .digest('hex');

    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'mcp',
            mounts: [
              {
                id: 'm-nested',
                agents: ['mcp'],
                kar: { graphPath: nestedProtoPath, graphSha256: nestedSha },
              },
            ],
          },
          mockService
        ),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /__proto__/.test(err.message)
    );

    const seenReads = [];
    const trackingService = {
      readAuthorizedMount(id) {
        seenReads.push(id);
        return { image: {} };
      },
    };
    const badPath = path.join(dir, 'missing.json');
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'mcp',
            mounts: [
              {
                id: 'dup',
                agents: ['mcp'],
                kar: { graphPath: badPath, graphSha256: 'a'.repeat(64) },
              },
              {
                id: 'dup',
                agents: ['mcp'],
                kar: { graphPath: badPath, graphSha256: 'b'.repeat(64) },
              },
            ],
          },
          trackingService
        ),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /Duplicate KAR graph mount id/.test(err.message)
    );
    assert.equal(seenReads.length, 0);

    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'mcp',
            mounts: [
              {
                id: 'm-boom',
                agents: ['mcp'],
                kar: { graphPath: protoGraphPath, graphSha256: protoSha },
              },
            ],
          },
          {
            readAuthorizedMount() {
              throw new TypeError('service-read-boom');
            },
          }
        ),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /Could not read authorized mount/.test(err.message)
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pinConfiguredGraphs rejects revoked Proxy and prototype-stripped WeakRef/FinalizationRegistry/Promise/Error/Date records', async () => {
  const { proxy: revokedProxy, revoke } = Proxy.revocable(
    { agentId: 'mcp', mounts: [] },
    {}
  );
  revoke();

  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    { agentId: 'mcp', mounts: [] }
  );
  const strippedRegistry = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    { agentId: 'mcp', mounts: [] }
  );
  const strippedPromise = Object.assign(
    Object.setPrototypeOf(Promise.resolve(1), null),
    { agentId: 'mcp', mounts: [] }
  );
  const strippedRejected = Object.assign(
    Object.setPrototypeOf(Promise.reject(new Error('silent')), null),
    { agentId: 'mcp', mounts: [] }
  );
  Promise.prototype.then.call(
    strippedRejected,
    () => {},
    () => {}
  );
  const strippedError = Object.assign(
    Object.setPrototypeOf(new Error('boom'), null),
    { agentId: 'mcp', mounts: [] }
  );
  const tagSpoofedError = Object.assign(
    Object.setPrototypeOf(new Error('spoofed'), null),
    { agentId: 'mcp', mounts: [], [Symbol.toStringTag]: 'Object' }
  );
  const strippedDate = Object.assign(Object.setPrototypeOf(new Date(), null), {
    agentId: 'mcp',
    mounts: [],
  });

  for (const exotic of [
    revokedProxy,
    strippedWeakRef,
    strippedRegistry,
    strippedPromise,
    strippedRejected,
    strippedError,
    tagSpoofedError,
    strippedDate,
  ]) {
    await assert.rejects(
      () => pinConfiguredGraphs(exotic, mockService),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /plain object/.test(err.message)
    );
    await assert.rejects(
      () =>
        pinConfiguredGraphs({ agentId: 'mcp', mounts: [exotic] }, mockService),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /plain object/.test(err.message)
    );
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'mcp',
            mounts: [{ id: 'm1', agents: ['mcp'], kar: exotic }],
          },
          mockService
        ),
      (err) =>
        err instanceof KnoloPluginError &&
        err.code === 'IMAGE_INVALID' &&
        /plain object/.test(err.message)
    );
  }

  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        { agentId: 'mcp', mounts: revokedProxy },
        mockService
      ),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /mounts must be an array/.test(err.message)
  );
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'mcp',
          mounts: [
            {
              id: 'm1',
              agents: revokedProxy,
              kar: { graphPath: '/tmp/g.json', graphSha256: 'a'.repeat(64) },
            },
          ],
        },
        mockService
      ),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /agents must be an array/.test(err.message)
  );
  await assert.rejects(
    () => pinConfiguredGraphs({ agentId: 'mcp', mounts: [] }, revokedProxy),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /readAuthorizedMount/.test(err.message)
  );
});
