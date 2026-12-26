import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  mountPack,
  resolveAgent,
  validateAgentDefinition,
} from '../dist/index.js';

function makeAgent(overrides = {}) {
  return {
    id: 'ops.agent',
    version: 1,
    systemPrompt: ['Be concise.'],
    retrievalDefaults: {
      namespace: ['ops'],
      topK: 4,
    },
    ...overrides,
  };
}

test('resolveAgent does not pollute retrievalOptions prototype or inject options from own __proto__ in caller query', async () => {
  const pack = await mountPack({
    src: await buildPack(
      [{ id: 'doc1', namespace: 'ops', text: 'Runbook content for ops.' }],
      {
        agents: {
          version: 1,
          agents: [makeAgent()],
        },
      }
    ),
  });

  const callerQuery = JSON.parse(
    '{"__proto__":{"semantic":{"enabled":true,"blend":{"enabled":true,"wSem":0.9}},"queryExpansion":{"enabled":false,"docs":9},"topK":99}}'
  );

  const resolved = resolveAgent(pack, {
    agentId: 'ops.agent',
    query: callerQuery,
  });

  assert.equal(
    Object.getPrototypeOf(resolved.retrievalOptions),
    Object.prototype
  );
  assert.equal(resolved.retrievalOptions.semantic, undefined);
  assert.equal(resolved.retrievalOptions.queryExpansion, undefined);
  assert.equal(resolved.retrievalOptions.topK, 4);
});

test('resolveAgent and validateAgentDefinition do not pollute prototypes or inject nested blend/options from own __proto__ in agent retrievalDefaults or caller semantic', async () => {
  const pollutedSemantic = JSON.parse(
    '{"enabled":true,"__proto__":{"blend":{"enabled":true,"wSem":0.9},"force":true,"topN":-1}}'
  );
  const pollutedQueryExpansion = JSON.parse(
    '{"enabled":true,"__proto__":{"docs":99,"weight":-5}}'
  );
  const agent = makeAgent({
    retrievalDefaults: {
      namespace: ['ops'],
      topK: 4,
      semantic: pollutedSemantic,
      queryExpansion: pollutedQueryExpansion,
    },
  });

  // Validation must not inherit invalid __proto__ fields (topN: -1 / weight: -5).
  assert.doesNotThrow(() => validateAgentDefinition(agent));

  const pack = await mountPack({
    src: await buildPack(
      [{ id: 'doc1', namespace: 'ops', text: 'Runbook content for ops.' }],
      {
        agents: {
          version: 1,
          agents: [agent],
        },
      }
    ),
  });

  const callerSemantic = JSON.parse(
    '{"topN":12,"__proto__":{"blend":{"enabled":true,"wLex":0.2}}}'
  );
  const resolved = resolveAgent(pack, {
    agentId: 'ops.agent',
    query: { semantic: callerSemantic },
  });

  assert.equal(
    Object.getPrototypeOf(resolved.retrievalOptions),
    Object.prototype
  );
  assert.equal(
    Object.getPrototypeOf(resolved.retrievalOptions.semantic),
    Object.prototype
  );
  assert.equal(
    Object.getPrototypeOf(resolved.retrievalOptions.queryExpansion),
    Object.prototype
  );
  assert.equal(resolved.retrievalOptions.semantic.enabled, true);
  assert.equal(resolved.retrievalOptions.semantic.topN, 12);
  assert.equal(resolved.retrievalOptions.semantic.blend, undefined);
  assert.equal(resolved.retrievalOptions.semantic.force, undefined);
  assert.equal(resolved.retrievalOptions.queryExpansion.enabled, true);
  assert.equal(resolved.retrievalOptions.queryExpansion.docs, undefined);
});
