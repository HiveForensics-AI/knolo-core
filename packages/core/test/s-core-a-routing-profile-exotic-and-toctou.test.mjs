import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  getAgentRoutingProfileV1,
  getPackRoutingProfilesV1,
} from '../dist/routing_profile.js';

test('getAgentRoutingProfileV1 snapshots toolPolicy once against getter TOCTOU and post-call mutation', () => {
  let modeReads = 0;
  let elemReads = 0;
  const tools = [];
  Object.defineProperty(tools, 0, {
    enumerable: true,
    get() {
      elemReads += 1;
      return elemReads === 1 ? 'search' : 'exec_shell';
    },
  });
  tools.length = 1;

  const livePolicy = {
    get mode() {
      modeReads += 1;
      return modeReads === 1 ? 'allow' : 'deny';
    },
    tools,
  };

  const profile = getAgentRoutingProfileV1({
    id: 'toctou.agent',
    toolPolicy: livePolicy,
  });

  assert.equal(modeReads, 1);
  assert.equal(elemReads, 1);
  assert.deepEqual(profile.toolPolicy, { mode: 'allow', tools: ['search'] });
  assert.deepEqual(profile.toolPolicySummary, {
    mode: 'mixed',
    allowed: ['search'],
  });

  // Mutating returned toolPolicy.tools must not affect toolPolicySummary.allowed
  profile.toolPolicy.tools.push('tampered');
  assert.deepEqual(profile.toolPolicySummary.allowed, ['search']);

  // Mid-loop mutation of tools.length fails closed to mode: 'unknown'
  const mutTools = ['search', 'cite'];
  Object.defineProperty(mutTools, 0, {
    enumerable: true,
    get() {
      mutTools.length = 1;
      return 'search';
    },
  });
  const mutProfile = getAgentRoutingProfileV1({
    id: 'mut.agent',
    toolPolicy: { mode: 'allow', tools: mutTools },
  });
  assert.deepEqual(mutProfile.toolPolicySummary, { mode: 'unknown' });
  assert.equal(mutProfile.toolPolicy, undefined);
});

test('routing_profile rejects exotic built-ins including stripped Errors and detects agents array length mutation', () => {
  const strippedError = Object.assign(new Error('x'), { id: 'e' });
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), { id: 'e' });
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  const argsObj = Object.assign(
    (function () {
      return arguments;
    })(),
    { id: 'e' }
  );
  const weakRefObj = Object.assign(new WeakRef({}), { id: 'e' });
  Object.setPrototypeOf(weakRefObj, null);
  const dateObj = Object.assign(new Date(), { id: 'e' });
  Object.setPrototypeOf(dateObj, null);
  const { proxy: revokedProxy, revoke } = Proxy.revocable({ id: 'e' }, {});
  revoke();

  for (const exotic of [
    strippedError,
    tagSpoofedError,
    argsObj,
    weakRefObj,
    dateObj,
    revokedProxy,
  ]) {
    assert.throws(() => getAgentRoutingProfileV1(exotic), TypeError);
    assert.throws(() => getPackRoutingProfilesV1(exotic), TypeError);
  }

  // Exotic toolPolicy treated as unknown rather than trusting expando properties
  const exoticPolicy = Object.assign(new Error('p'), {
    mode: 'allow',
    tools: ['search'],
  });
  Object.setPrototypeOf(exoticPolicy, null);
  const prof = getAgentRoutingProfileV1({
    id: 'exotic-policy.agent',
    toolPolicy: exoticPolicy,
  });
  assert.deepEqual(prof.toolPolicySummary, { mode: 'unknown' });
  assert.equal(prof.toolPolicy, undefined);

  // Mid-loop mutation of pack.meta.agents.agents.length throws TypeError
  const mutAgents = [{ id: 'a1' }, { id: 'a2' }];
  Object.defineProperty(mutAgents, 0, {
    enumerable: true,
    get() {
      mutAgents.length = 1;
      return { id: 'a1' };
    },
  });
  assert.throws(
    () =>
      getPackRoutingProfilesV1({
        meta: { agents: { agents: mutAgents } },
      }),
    TypeError
  );

  // Cross-realm plain agent accepted
  const crossAgent = vm.runInNewContext(
    '({ id: "cross.agent", metadata: { tags: "alpha, beta" }, toolPolicy: { mode: "deny", tools: ["rm"] } })'
  );
  const crossProf = getAgentRoutingProfileV1(crossAgent);
  assert.equal(crossProf.agentId, 'cross.agent');
  assert.deepEqual(crossProf.tags, ['alpha', 'beta']);
  assert.deepEqual(crossProf.toolPolicySummary, {
    mode: 'mixed',
    denied: ['rm'],
  });
});
