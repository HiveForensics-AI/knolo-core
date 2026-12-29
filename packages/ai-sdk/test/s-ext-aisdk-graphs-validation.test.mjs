import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { compileCegSource, parseCegSource } from '@knolo/core/kar/authoring';
import { KnoloPluginError } from '@knolo/tools';
import { pinConfiguredGraphs } from '../dist/graphs.js';

const encoder = new TextEncoder();

async function createBoundGraphFixture(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-aisdk-graphs-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const image = createKnowledgeImageV5({
    actor: 'aisdk-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('The customer may cancel. evidence'),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const parsed = parseCegSource(`format: ceg-source-1
concepts:
  customer:
    label: Customer
  allowance:
    label: Allowance
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: permits
    to: allowance
bindings:
  - concept: allowance
    evidence: policy
    requirements:
      - cancel-allowed
requirements:
  - cancel-allowed
`);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const graphBytes = encoder.encode(JSON.stringify(compiled.sidecar));
  const graphSha256 = createHash('sha256').update(graphBytes).digest('hex');
  const graphPath = path.join(dir, 'graph.json');
  await writeFile(graphPath, graphBytes);

  const service = {
    readAuthorizedMount() {
      return { image: image.bytes };
    },
  };
  return { dir, image, graphPath, graphSha256, service };
}

test('pinConfiguredGraphs rejects exotic built-ins, prototype-stripped Errors, and arguments', async (t) => {
  const { graphPath, graphSha256, service } = await createBoundGraphFixture(t);
  const validConfig = {
    agentId: 'agent-1',
    maxImageBytes: 1024 * 1024,
    mounts: [
      {
        id: 'm1',
        agents: ['agent-1'],
        kar: { graphPath, graphSha256 },
      },
    ],
  };

  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const tagSpoofedError = Object.defineProperty(
    Object.setPrototypeOf(new Error('spoof'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const protoTagError = Object.setPrototypeOf(
    new Error('proto-spoof'),
    Object.create(null, { [Symbol.toStringTag]: { value: 'Object' } })
  );
  const argsObj = (function () {
    return arguments;
  })(1, 2);

  for (const badConfig of [
    null,
    undefined,
    'str',
    [],
    Object.assign(new Date(), validConfig),
    Object.assign(new Map(), validConfig),
    Object.assign(Object.setPrototypeOf(new Map(), null), validConfig),
    Object.assign(Object.setPrototypeOf(new Set(), null), validConfig),
    Object.assign(Object.setPrototypeOf(new WeakMap(), null), validConfig),
    Object.assign(Object.setPrototypeOf(new WeakSet(), null), validConfig),
    Object.assign(Object.setPrototypeOf(new Uint8Array(4), null), validConfig),
    Object.assign(Object.setPrototypeOf(new ArrayBuffer(4), null), validConfig),
    Object.assign(
      Object.setPrototypeOf(new DataView(new ArrayBuffer(4)), null),
      validConfig
    ),
    Object.assign(strippedError, validConfig),
    Object.assign(tagSpoofedError, validConfig),
    Object.assign(protoTagError, validConfig),
    Object.assign(argsObj, validConfig),
  ]) {
    await assert.rejects(
      () => pinConfiguredGraphs(badConfig, service),
      (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
    );
  }

  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          ...validConfig,
          mounts: [
            {
              id: 'm1',
              agents: ['agent-1'],
              kar: Object.assign(new Date(), { graphPath, graphSha256 }),
            },
          ],
        },
        service
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );
});

test('pinConfiguredGraphs rejects inherited kar, sparse arrays, duplicate mount ids, invalid maxImageBytes, and __proto__ graph JSON', async (t) => {
  const { dir, graphPath, graphSha256, service } =
    await createBoundGraphFixture(t);

  // Custom-prototype mount object fails closed (no Object.prototype mutation)
  const customProtoMount = Object.assign(
    Object.create({ kar: { graphPath, graphSha256 } }),
    { id: 'm1', agents: ['agent-1'] }
  );
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: [customProtoMount],
        },
        service
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );

  // Custom prototype whose parent prototype is null also fails closed, while true null-prototype records are accepted
  const nullParent = Object.assign(Object.create(null), {
    kar: { graphPath, graphSha256 },
  });
  const inheritedMount = Object.assign(Object.create(nullParent), {
    id: 'm1',
    agents: ['agent-1'],
  });
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: [inheritedMount],
        },
        service
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );
  const nullProtoMount = Object.assign(Object.create(null), {
    id: 'm1',
    agents: ['agent-1'],
  });
  const nullProtoResult = await pinConfiguredGraphs(
    {
      agentId: 'agent-1',
      maxImageBytes: 1024 * 1024,
      mounts: [nullProtoMount],
    },
    service
  );
  assert.equal(nullProtoResult.size, 0);

  // Sparse agents array using local Array prototype
  const sparseProto = Object.create(Array.prototype);
  sparseProto[1] = 'agent-1';
  const sparseAgents = Object.setPrototypeOf(['other', ,], sparseProto);
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: [
            { id: 'm1', agents: sparseAgents, kar: { graphPath, graphSha256 } },
          ],
        },
        service
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );

  // Huge sparse array fails closed in O(1) without OOM
  const hugeSparse = [];
  hugeSparse[5_000_000] = {
    id: 'm1',
    agents: ['agent-1'],
    kar: { graphPath, graphSha256 },
  };
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: hugeSparse,
        },
        service
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );

  // Duplicate mount IDs
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: [
            { id: 'dup', agents: ['agent-1'], kar: { graphPath, graphSha256 } },
            { id: 'dup', agents: ['agent-1'], kar: { graphPath, graphSha256 } },
          ],
        },
        service
      ),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /Duplicate KAR graph mount id/.test(err.message)
  );

  // Invalid maxImageBytes values
  for (const badMax of [
    0,
    -1,
    -0,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '1024',
  ]) {
    await assert.rejects(
      () =>
        pinConfiguredGraphs(
          {
            agentId: 'agent-1',
            maxImageBytes: badMax,
            mounts: [
              {
                id: 'm1',
                agents: ['agent-1'],
                kar: { graphPath, graphSha256 },
              },
            ],
          },
          service
        ),
      (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
    );
  }

  // Malformed SHA-256 pin (uppercase) and NUL byte in graphPath
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: [
            {
              id: 'm1',
              agents: ['agent-1'],
              kar: { graphPath, graphSha256: graphSha256.toUpperCase() },
            },
          ],
        },
        service
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );

  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: [
            {
              id: 'm1',
              agents: ['agent-1'],
              kar: { graphPath: `${graphPath}\0`, graphSha256 },
            },
          ],
        },
        service
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );

  // JSON graph with own __proto__ key
  const protoJson = '{"__proto__":{"polluted":true},"nested":{}}';
  const protoBytes = encoder.encode(protoJson);
  const protoPath = path.join(dir, 'proto-graph.json');
  await writeFile(protoPath, protoBytes);
  const protoSha = createHash('sha256').update(protoBytes).digest('hex');
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: [
            {
              id: 'm1',
              agents: ['agent-1'],
              kar: { graphPath: protoPath, graphSha256: protoSha },
            },
          ],
        },
        service
      ),
    (err) =>
      err instanceof KnoloPluginError &&
      err.code === 'IMAGE_INVALID' &&
      /__proto__/.test(err.message)
  );

  // Single-read TOCTOU getter on graphSha256
  let shaReads = 0;
  const toctouKar = { graphPath };
  Object.defineProperty(toctouKar, 'graphSha256', {
    enumerable: true,
    get() {
      shaReads += 1;
      return shaReads === 1 ? graphSha256 : '0'.repeat(64);
    },
  });
  const ok = await pinConfiguredGraphs(
    {
      agentId: 'agent-1',
      maxImageBytes: 1024 * 1024,
      mounts: [{ id: 'm1', agents: ['agent-1'], kar: toctouKar }],
    },
    service
  );
  assert.equal(ok.size, 1);
  assert.equal(shaReads, 1);

  // Revoked Proxy passed as mounts, agents, config, or service fails closed as IMAGE_INVALID
  const { proxy: revokedMounts, revoke: revokeMounts } = Proxy.revocable(
    [],
    {}
  );
  revokeMounts();
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: revokedMounts,
        },
        service
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );

  const { proxy: revokedAgents, revoke: revokeAgents } = Proxy.revocable(
    ['agent-1'],
    {}
  );
  revokeAgents();
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: [
            {
              id: 'm1',
              agents: revokedAgents,
              kar: { graphPath, graphSha256 },
            },
          ],
        },
        service
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );

  const { proxy: revokedService, revoke: revokeService } = Proxy.revocable(
    service,
    {}
  );
  revokeService();
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: [],
        },
        revokedService
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );

  // Throwing getter on config property fails closed as IMAGE_INVALID
  const throwingConfig = {
    get agentId() {
      throw new Error('getter boom');
    },
    maxImageBytes: 1024,
    mounts: [],
  };
  await assert.rejects(
    () => pinConfiguredGraphs(throwingConfig, service),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );

  // Prototype-stripped WeakRef, FinalizationRegistry, and resolved/rejected Promise are rejected with 0 unhandledRejection
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
    const strippedRegistry = Object.setPrototypeOf(
      new FinalizationRegistry(() => {}),
      null
    );
    const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
    const strippedRejected = Object.setPrototypeOf(
      Promise.reject(new Error('silent')),
      null
    );
    Promise.prototype.then.call(
      strippedRejected,
      () => {},
      () => {}
    );
    for (const exotic of [
      strippedWeakRef,
      strippedRegistry,
      strippedPromise,
      strippedRejected,
    ]) {
      await assert.rejects(
        () => pinConfiguredGraphs(exotic, service),
        (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
      );
    }
    await new Promise((r) => setImmediate(r));
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }

  // Single-read getter on mounts[0] and multi-chunk (>135 KiB) padded JSON graph
  const rawGraphText = JSON.stringify(
    JSON.parse(
      new TextDecoder().decode(
        await (await import('node:fs/promises')).readFile(graphPath)
      )
    )
  );
  const paddedGraphBytes = encoder.encode(
    `${' '.repeat(140_000)}${rawGraphText}`
  );
  const paddedGraphPath = path.join(dir, 'padded-graph.json');
  await writeFile(paddedGraphPath, paddedGraphBytes);
  const paddedGraphSha = createHash('sha256')
    .update(paddedGraphBytes)
    .digest('hex');

  let mountElemReads = 0;
  const singleReadMounts = [];
  Object.defineProperty(singleReadMounts, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mountElemReads += 1;
      return {
        id: 'm-padded',
        agents: ['agent-1'],
        kar: { graphPath: paddedGraphPath, graphSha256: paddedGraphSha },
      };
    },
  });
  singleReadMounts.length = 1;
  const paddedResult = await pinConfiguredGraphs(
    {
      agentId: 'agent-1',
      maxImageBytes: 1024 * 1024,
      mounts: singleReadMounts,
    },
    service
  );
  assert.equal(paddedResult.size, 1);
  assert.equal(mountElemReads, 1);

  // Stripped MapIterator, SetIterator, ArrayIterator, StringIterator, RegExpStringIterator, URL, URLSearchParams, DOMException, AbortSignal, Blob, TextEncoder/Decoder
  const strippedExotics = [
    new Map().entries(),
    new Set().values(),
    [1].values(),
    'a'[Symbol.iterator](),
    'a'.matchAll(/a/g),
    new URL('https://example.test'),
    new URLSearchParams('a=1'),
    new DOMException('boom'),
    new AbortController().signal,
    new Blob(['a']),
    new TextEncoder(),
    new TextDecoder(),
  ].map((obj) =>
    Object.setPrototypeOf(
      Object.assign(obj, {
        agentId: 'agent-1',
        maxImageBytes: 1024 * 1024,
        mounts: [],
      }),
      null
    )
  );
  for (const bad of strippedExotics) {
    await assert.rejects(
      () => pinConfiguredGraphs(bad, service),
      (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
    );
  }

  // Getter throwing a revoked Proxy inside snapshotDenseArray must fail closed as KnoloPluginError, not raw TypeError
  const { proxy: thrownRevoked, revoke: revokeThrown } = Proxy.revocable(
    {},
    {}
  );
  revokeThrown();
  const throwingProxyMounts = [];
  Object.defineProperty(throwingProxyMounts, 0, {
    enumerable: true,
    configurable: true,
    get() {
      throw thrownRevoked;
    },
  });
  throwingProxyMounts.length = 1;
  await assert.rejects(
    () =>
      pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: throwingProxyMounts,
        },
        service
      ),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
  );
});
