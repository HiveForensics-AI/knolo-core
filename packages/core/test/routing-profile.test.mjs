import assert from 'node:assert/strict';
import test from 'node:test';
import { getAgentRoutingProfileV1 } from '../dist/routing_profile.js';

test('getAgentRoutingProfileV1 ignores prototype-inherited metadata and toolPolicy fields', () => {
  const inheritedMeta = Object.create({
    heading: 'Inherited Heading',
    tags: 'a, b',
    examples: 'example one',
    capabilities: '["cap1"]',
  });
  const inheritedPolicy = Object.create({
    mode: 'allow',
    tools: ['secret_tool'],
  });
  const profile = getAgentRoutingProfileV1({
    id: 'proto.agent',
    version: 1,
    systemPrompt: ['hello'],
    retrievalDefaults: { namespace: ['  support  '] },
    metadata: inheritedMeta,
    toolPolicy: inheritedPolicy,
  });
  assert.equal(profile.heading, undefined);
  assert.deepEqual(profile.tags, []);
  assert.deepEqual(profile.examples, []);
  assert.deepEqual(profile.capabilities, []);
  assert.equal(profile.namespace, 'support');
  assert.deepEqual(profile.toolPolicySummary, { mode: 'unknown' });
});

test('getAgentRoutingProfileV1 handles missing retrievalDefaults, non-string tools, and defensive tool copies', () => {
  const tools = ['search', 'cite'];
  const profile = getAgentRoutingProfileV1({
    id: 'safe.agent',
    version: 1,
    systemPrompt: ['hello'],
    retrievalDefaults: undefined,
    toolPolicy: { mode: 'allow', tools },
  });
  assert.equal(profile.namespace, undefined);
  assert.deepEqual(profile.toolPolicySummary, {
    mode: 'mixed',
    allowed: ['search', 'cite'],
  });
  tools.push('mutated');
  assert.deepEqual(profile.toolPolicySummary.allowed, ['search', 'cite']);

  const badTools = getAgentRoutingProfileV1({
    id: 'bad-tools.agent',
    version: 1,
    systemPrompt: ['hello'],
    retrievalDefaults: { namespace: ['ns'] },
    toolPolicy: { mode: 'deny', tools: ['ok', 42] },
  });
  assert.deepEqual(badTools.toolPolicySummary, { mode: 'unknown' });
});
