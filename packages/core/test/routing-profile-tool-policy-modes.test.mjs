import assert from 'node:assert/strict';
import test from 'node:test';
import { getAgentRoutingProfileV1 } from '../dist/routing_profile.js';

function baseAgent(toolPolicy) {
  return {
    id: 'policy.agent',
    version: 1,
    systemPrompt: ['hello'],
    retrievalDefaults: { namespace: ['default'] },
    toolPolicy,
  };
}

test('snapshotToolPolicy classifies empty allow as deny_all and empty deny as allow_all', () => {
  const denyAll = getAgentRoutingProfileV1(
    baseAgent({ mode: 'allow', tools: [] })
  );
  assert.deepEqual(denyAll.toolPolicySummary, {
    mode: 'deny_all',
    allowed: [],
  });
  assert.deepEqual(denyAll.toolPolicy, { mode: 'allow', tools: [] });

  const allowAll = getAgentRoutingProfileV1(
    baseAgent({ mode: 'deny', tools: [] })
  );
  assert.deepEqual(allowAll.toolPolicySummary, {
    mode: 'allow_all',
    denied: [],
  });
  assert.deepEqual(allowAll.toolPolicy, { mode: 'deny', tools: [] });
});

test('snapshotToolPolicy rejects blank and whitespace-only tool names as unknown', () => {
  for (const policy of [
    { mode: 'allow', tools: ['   '] },
    { mode: 'allow', tools: ['search', '\t\n'] },
    { mode: 'deny', tools: [''] },
    { mode: 'deny', tools: ['write', '   '] },
  ]) {
    const profile = getAgentRoutingProfileV1(baseAgent(policy));
    assert.deepEqual(profile.toolPolicySummary, { mode: 'unknown' });
  }
});

test('snapshotToolPolicy classifies non-empty allow and deny policies as mixed', () => {
  const allowMixed = getAgentRoutingProfileV1(
    baseAgent({ mode: 'allow', tools: ['search', 'cite'] })
  );
  assert.deepEqual(allowMixed.toolPolicySummary, {
    mode: 'mixed',
    allowed: ['search', 'cite'],
  });

  const denyMixed = getAgentRoutingProfileV1(
    baseAgent({ mode: 'deny', tools: ['delete'] })
  );
  assert.deepEqual(denyMixed.toolPolicySummary, {
    mode: 'mixed',
    denied: ['delete'],
  });
});
