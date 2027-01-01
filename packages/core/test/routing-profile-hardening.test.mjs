import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAgentRoutingProfileV1,
  getPackRoutingProfilesV1,
} from '../dist/routing_profile.js';

test('getAgentRoutingProfileV1 fails closed on falsy non-undefined toolPolicy and sparse tools arrays', () => {
  for (const badPolicy of [null, false, 0, '']) {
    const profile = getAgentRoutingProfileV1({
      id: 'agent-falsy',
      version: 1,
      systemPrompt: ['hi'],
      retrievalDefaults: { namespace: ['default'] },
      toolPolicy: badPolicy,
    });
    assert.deepEqual(profile.toolPolicySummary, { mode: 'unknown' });
  }

  // Omitted / undefined toolPolicy stays allow_all.
  const openProfile = getAgentRoutingProfileV1({
    id: 'agent-open',
    version: 1,
    systemPrompt: ['hi'],
    retrievalDefaults: { namespace: ['default'] },
  });
  assert.deepEqual(openProfile.toolPolicySummary, { mode: 'allow_all' });

  // Sparse tools array must not pass .every() and leak undefined into allowed/denied.
  const sparseTools = new Array(2);
  sparseTools[0] = 'search';
  const sparseProfile = getAgentRoutingProfileV1({
    id: 'agent-sparse',
    version: 1,
    systemPrompt: ['hi'],
    retrievalDefaults: { namespace: ['default'] },
    toolPolicy: { mode: 'allow', tools: sparseTools },
  });
  assert.deepEqual(sparseProfile.toolPolicySummary, { mode: 'unknown' });
});

test('getAgentRoutingProfileV1 and getPackRoutingProfilesV1 require own agent/pack fields and dense arrays', () => {
  assert.throws(() => getAgentRoutingProfileV1(null), TypeError);
  assert.throws(() => getAgentRoutingProfileV1([]), TypeError);
  assert.throws(
    () =>
      getAgentRoutingProfileV1(
        Object.create({
          id: 'inherited-id',
          metadata: { heading: 'Inherited' },
          toolPolicy: { mode: 'allow', tools: ['secret'] },
        })
      ),
    TypeError
  );

  // Own id with inherited metadata/toolPolicy/retrievalDefaults ignores inherited fields.
  const agentWithInherited = Object.assign(
    Object.create({
      description: 'inherited desc',
      metadata: { heading: 'Leaked Heading', tags: 'admin' },
      retrievalDefaults: { namespace: ['admin'] },
      toolPolicy: { mode: 'deny', tools: ['write'] },
    }),
    { id: 'own-agent' }
  );
  const profile = getAgentRoutingProfileV1(agentWithInherited);
  assert.equal(profile.agentId, 'own-agent');
  assert.equal(profile.heading, undefined);
  assert.equal(profile.description, undefined);
  assert.equal(profile.namespace, undefined);
  assert.deepEqual(profile.tags, []);
  assert.deepEqual(profile.toolPolicySummary, { mode: 'allow_all' });

  // Sparse namespace array must not read inherited Array.prototype[0].
  const sparseNs = new Array(1);
  const nsProfile = getAgentRoutingProfileV1({
    id: 'sparse-ns',
    retrievalDefaults: { namespace: sparseNs },
  });
  assert.equal(nsProfile.namespace, undefined);

  // getPackRoutingProfilesV1 validates pack shape, ignores inherited agents, and rejects sparse agents.
  assert.throws(() => getPackRoutingProfilesV1(null), TypeError);
  assert.deepEqual(
    getPackRoutingProfilesV1({
      meta: Object.create({ agents: { version: 1, agents: [{ id: 'x' }] } }),
    }),
    []
  );
  const sparseAgents = new Array(2);
  sparseAgents[0] = { id: 'valid-agent' };
  assert.throws(
    () =>
      getPackRoutingProfilesV1({
        meta: { agents: { version: 1, agents: sparseAgents } },
      }),
    /sparse/i
  );
});
