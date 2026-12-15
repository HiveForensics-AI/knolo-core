import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getAgentRoutingProfileV1,
  getPackRoutingProfilesV1,
} from '../dist/index.js';

test('getAgentRoutingProfileV1 ignores inherited metadata/policy fields and tolerates missing retrievalDefaults', () => {
  const inheritedMetadata = Object.create({
    heading: 'Inherited Heading',
    tags: 'secret-tag',
    examples: 'secret-example',
    capabilities: 'admin',
  });
  const inheritedPolicy = Object.create({
    mode: 'allow',
    tools: ['shell_exec'],
  });

  const profile = getAgentRoutingProfileV1({
    id: 'agent-1',
    metadata: inheritedMetadata,
    toolPolicy: inheritedPolicy,
  });

  assert.equal(profile.agentId, 'agent-1');
  assert.equal(profile.heading, undefined);
  assert.equal(profile.namespace, undefined);
  assert.deepEqual(profile.tags, []);
  assert.deepEqual(profile.examples, []);
  assert.deepEqual(profile.capabilities, []);
  assert.deepEqual(profile.toolPolicySummary, { mode: 'unknown' });
});

test('getAgentRoutingProfileV1 rejects invalid agents, sparse/non-string tool lists, and defensively copies tool lists', () => {
  for (const badAgent of [null, undefined, [], { id: '' }, { id: '   ' }]) {
    assert.throws(
      () => getAgentRoutingProfileV1(badAgent),
      /Invalid agent definition/
    );
  }

  const sparseTools = new Array(2);
  sparseTools[0] = 'knolo_search';
  const sparseProfile = getAgentRoutingProfileV1({
    id: 'agent-sparse',
    toolPolicy: { mode: 'allow', tools: sparseTools },
  });
  assert.deepEqual(sparseProfile.toolPolicySummary, { mode: 'unknown' });

  const tools = ['knolo_search'];
  const goodProfile = getAgentRoutingProfileV1({
    id: 'agent-good',
    retrievalDefaults: { namespace: ['docs'] },
    toolPolicy: { mode: 'allow', tools },
  });
  assert.equal(goodProfile.namespace, 'docs');
  assert.deepEqual(goodProfile.toolPolicySummary, {
    mode: 'mixed',
    allowed: ['knolo_search'],
  });
  tools.push('mutated');
  assert.deepEqual(goodProfile.toolPolicySummary.allowed, ['knolo_search']);
});

test('getPackRoutingProfilesV1 rejects malformed packs and sparse agent arrays', () => {
  assert.throws(() => getPackRoutingProfilesV1(null), /Invalid pack/);
  const sparseAgents = new Array(2);
  sparseAgents[0] = { id: 'agent-1' };
  assert.throws(
    () =>
      getPackRoutingProfilesV1({
        meta: { agents: { agents: sparseAgents } },
      }),
    /must not contain holes/
  );
});
