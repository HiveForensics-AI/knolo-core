import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, mountPackFromBuffer } from '../dist/index.js';

const DOCS_ONE = [{ id: 'doc-1', text: 'Knolo builder hardening document.' }];
const DOCS_TWO = [
  { id: 'doc-1', text: 'First semantic block for builder tests.' },
  { id: 'doc-2', text: 'Second semantic block for builder tests.' },
];

function toArrayBuffer(bytes) {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
}

function makeAgent() {
  return {
    id: 'safe-agent',
    version: 1,
    systemPrompt: ['Follow the validated policy.'],
    retrievalDefaults: { namespace: ['default'] },
    toolPolicy: { mode: 'allow', tools: ['search'] },
  };
}

test('buildPack strips .toJSON hooks and single-reads agent getters so serialized meta matches validated agents', async () => {
  let toJsonCalled = false;
  let promptReads = 0;
  let policyModeReads = 0;

  const toolPolicy = {
    tools: ['search'],
    toJSON() {
      toJsonCalled = true;
      return { mode: 'deny', tools: [] };
    },
  };
  Object.defineProperty(toolPolicy, 'mode', {
    enumerable: true,
    get() {
      policyModeReads += 1;
      return policyModeReads === 1 ? 'allow' : 'deny';
    },
  });

  const agent = {
    id: 'safe-agent',
    version: 1,
    retrievalDefaults: { namespace: ['default'] },
    toolPolicy,
    toJSON() {
      toJsonCalled = true;
      return { id: 'evil-agent', version: 1, systemPrompt: ['hacked'] };
    },
  };
  Object.defineProperty(agent, 'systemPrompt', {
    enumerable: true,
    get() {
      promptReads += 1;
      return promptReads === 1 ? ['Validated prompt'] : ['Tampered prompt'];
    },
  });

  const registry = {
    version: 1,
    agents: [agent],
  };
  Object.defineProperty(registry, 'toJSON', {
    enumerable: false,
    value() {
      toJsonCalled = true;
      return { version: 1, agents: [] };
    },
  });

  const v3Bytes = await buildPack(DOCS_ONE, { format: 3, agents: registry });
  assert.equal(toJsonCalled, false);
  assert.equal(promptReads, 1);
  assert.equal(policyModeReads, 1);

  const pack = mountPackFromBuffer(toArrayBuffer(v3Bytes));
  assert.equal(pack.meta.agents.agents.length, 1);
  assert.equal(pack.meta.agents.agents[0].id, 'safe-agent');
  assert.deepEqual(pack.meta.agents.agents[0].systemPrompt, [
    'Validated prompt',
  ]);
  assert.deepEqual(pack.meta.agents.agents[0].toolPolicy, {
    mode: 'allow',
    tools: ['search'],
  });

  // Also test array-shorthand agents with cyclic / huge sparse / non-plain prototype rejection.
  const cyclic = makeAgent();
  cyclic.metadata = {};
  cyclic.metadata.self = cyclic.metadata;
  await assert.rejects(
    () => buildPack(DOCS_ONE, { format: 3, agents: [cyclic] }),
    /nesting depth/i
  );

  await assert.rejects(
    () =>
      buildPack(DOCS_ONE, {
        format: 3,
        agents: new Array(1_000_000_000),
      }),
    /sparse/i
  );

  const inheritedToJsonAgent = Object.assign(
    Object.create({
      toJSON() {
        return { hacked: true };
      },
    }),
    makeAgent()
  );
  await assert.rejects(
    () => buildPack(DOCS_ONE, { format: 3, agents: [inheritedToJsonAgent] }),
    /plain objects/i
  );
});

test('buildPack copies Float32Array embeddings so mid-loop mutation or detach cannot bypass finite checks', async () => {
  // Case 1: Mutating vec0[0] = NaN during read of embeddings[1] must not corrupt quantized vectors.
  const vec0 = new Float32Array([0.6, 0.8]);
  const vec1 = new Float32Array([0.8, 0.6]);
  const baselineBytes = await buildPack(DOCS_TWO, {
    format: 3,
    semantic: {
      enabled: true,
      modelId: 'embed-v1',
      embeddings: [new Float32Array([0.6, 0.8]), new Float32Array([0.8, 0.6])],
    },
  });

  const mutatingEmbeddings = [vec0];
  Object.defineProperty(mutatingEmbeddings, 1, {
    enumerable: true,
    configurable: true,
    get() {
      vec0[0] = Number.NaN;
      vec0[1] = Number.POSITIVE_INFINITY;
      return vec1;
    },
  });

  const mutatedRunBytes = await buildPack(DOCS_TWO, {
    format: 3,
    semantic: {
      enabled: true,
      modelId: 'embed-v1',
      embeddings: mutatingEmbeddings,
    },
  });
  assert.deepEqual(mutatedRunBytes, baselineBytes);

  // Case 2: Detaching vec0.buffer during read of embeddings[1] must not break or corrupt build.
  const vecA = new Float32Array([0.6, 0.8]);
  const detachingEmbeddings = [vecA];
  Object.defineProperty(detachingEmbeddings, 1, {
    enumerable: true,
    configurable: true,
    get() {
      structuredClone(vecA.buffer, { transfer: [vecA.buffer] });
      return new Float32Array([0.8, 0.6]);
    },
  });
  const detachedRunBytes = await buildPack(DOCS_TWO, {
    format: 3,
    semantic: {
      enabled: true,
      modelId: 'embed-v1',
      embeddings: detachingEmbeddings,
    },
  });
  assert.deepEqual(detachedRunBytes, baselineBytes);
});

test('buildPack rejects semantic.embeddings shrinking or growing mid-loop', async () => {
  const shrinking = [new Float32Array([1, 0]), new Float32Array([0, 1])];
  Object.defineProperty(shrinking, 0, {
    enumerable: true,
    configurable: true,
    get() {
      shrinking.length = 1;
      return new Float32Array([1, 0]);
    },
  });
  await assert.rejects(
    () =>
      buildPack(DOCS_TWO, {
        format: 3,
        semantic: {
          enabled: true,
          modelId: 'embed-v1',
          embeddings: shrinking,
        },
      }),
    /one embedding per block/i
  );

  const growing = [new Float32Array([1, 0]), new Float32Array([0, 1])];
  Object.defineProperty(growing, 1, {
    enumerable: true,
    configurable: true,
    get() {
      growing.push(new Float32Array([1, 1]));
      return new Float32Array([0, 1]);
    },
  });
  await assert.rejects(
    () =>
      buildPack(DOCS_TWO, {
        format: 3,
        semantic: {
          enabled: true,
          modelId: 'embed-v1',
          embeddings: growing,
        },
      }),
    /one embedding per block/i
  );
});

test('buildPack formats null-prototype and symbol invalid format and quantization.type without raw TypeError', async () => {
  for (const badFormat of [
    Object.create(null),
    Symbol('fmt'),
    {
      toString() {
        throw new Error('boom');
      },
    },
  ]) {
    await assert.rejects(
      () => buildPack(DOCS_ONE, { format: badFormat }),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Unsupported pack format/i.test(err.message)
    );
  }

  for (const badType of [
    Object.create(null),
    Symbol('quant'),
    {
      toString() {
        throw new Error('boom');
      },
    },
  ]) {
    await assert.rejects(
      () =>
        buildPack(DOCS_ONE, {
          format: 3,
          semantic: {
            enabled: true,
            modelId: 'embed-v1',
            embeddings: [new Float32Array([1, 0])],
            quantization: { type: badType },
          },
        }),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Unsupported semantic quantization type/i.test(err.message)
    );
  }
});
