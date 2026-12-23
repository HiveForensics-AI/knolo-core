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
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-mastra-graphs-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const image = createKnowledgeImageV5({
    actor: 'mastra-test',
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

test('mastra pinConfiguredGraphs rejects exotic built-ins, prototype-stripped Errors, and arguments', async (t) => {
  const { graphPath, graphSha256, service } = await createBoundGraphFixture(t);
  const validConfig = {
    agentId: 'agent-1',
    maxImageBytes: 1024 * 1024,
    mounts: [
      { id: 'm1', agents: ['agent-1'], kar: { graphPath, graphSha256 } },
    ],
  };

  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const tagSpoofedError = Object.defineProperty(
    Object.setPrototypeOf(new Error('spoof'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return arguments;
  })(1, 2);

  for (const badConfig of [
    null,
    undefined,
    [],
    Object.assign(new Date(), validConfig),
    Object.assign(new Map(), validConfig),
    Object.assign(strippedError, validConfig),
    Object.assign(tagSpoofedError, validConfig),
    Object.assign(argsObj, validConfig),
  ]) {
    await assert.rejects(
      () => pinConfiguredGraphs(badConfig, service),
      (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
    );
  }
});

test('mastra pinConfiguredGraphs rejects duplicate mount ids, sparse arrays, invalid maxImageBytes, __proto__ graphs, and double-reads', async (t) => {
  const { dir, graphPath, graphSha256, service } =
    await createBoundGraphFixture(t);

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
  assert.equal(
    (
      await pinConfiguredGraphs(
        {
          agentId: 'agent-1',
          maxImageBytes: 1024 * 1024,
          mounts: [nullProtoMount],
        },
        service
      )
    ).size,
    0
  );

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

  for (const badMax of [0, -1, -0, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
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

  const protoBytes = encoder.encode('{"__proto__":{"polluted":true}}');
  const protoPath = path.join(dir, 'proto.json');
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

  let reads = 0;
  const toctouKar = { graphPath };
  Object.defineProperty(toctouKar, 'graphSha256', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? graphSha256 : '0'.repeat(64);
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
  assert.equal(reads, 1);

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

  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
  for (const exotic of [strippedWeakRef, strippedRegistry, strippedPromise]) {
    await assert.rejects(
      () => pinConfiguredGraphs(exotic, service),
      (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_INVALID'
    );
  }
});
