import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  getAgentRoutingProfileV1,
  getPackRoutingProfilesV1,
} from '../dist/routing_profile.js';

test('getAgentRoutingProfileV1 reads toolPolicy.tools entries once, snapshots toolPolicy, and rejects mutating length', () => {
  // Single-read check: getter at tools[0] returns 'search' on first read and 123 on second.
  let toolReads = 0;
  const tools = ['placeholder'];
  Object.defineProperty(tools, 0, {
    enumerable: true,
    get() {
      toolReads += 1;
      return toolReads === 1 ? 'search' : 123;
    },
  });
  const policy = { mode: 'allow', tools };
  const profile = getAgentRoutingProfileV1({
    id: 'single-read-agent',
    toolPolicy: policy,
  });
  assert.equal(toolReads, 1);
  assert.deepEqual(profile.toolPolicySummary, {
    mode: 'mixed',
    allowed: ['search'],
  });
  assert.deepEqual(profile.toolPolicy, { mode: 'allow', tools: ['search'] });

  // Mutating caller tools array after profile extraction must not desync profile.toolPolicy or summary.
  tools.push('exec');
  assert.deepEqual(profile.toolPolicy, { mode: 'allow', tools: ['search'] });
  assert.deepEqual(profile.toolPolicySummary, {
    mode: 'mixed',
    allowed: ['search'],
  });

  // Mid-loop tools.length mutation fails closed to mode: 'unknown'.
  const mutatingTools = ['search', 'read'];
  Object.defineProperty(mutatingTools, 0, {
    enumerable: true,
    get() {
      mutatingTools.push('write');
      return 'search';
    },
  });
  const mutatedProfile = getAgentRoutingProfileV1({
    id: 'mutating-tools-agent',
    toolPolicy: { mode: 'allow', tools: mutatingTools },
  });
  assert.deepEqual(mutatedProfile.toolPolicySummary, { mode: 'unknown' });
});

test('getAgentRoutingProfileV1 and getPackRoutingProfilesV1 reject exotic built-ins, prototype-stripped objects, and mutating agents length', () => {
  const strippedMap = Object.setPrototypeOf(new Map(), null);
  strippedMap.id = 'agent-map';
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  strippedError.id = 'agent-err';
  const crossRealmError = vm.runInNewContext('new Error("x")');
  crossRealmError.id = 'agent-cross-err';
  const argsObj = (function () {
    return arguments;
  })();
  argsObj.id = 'agent-args';
  const taggedObj = { id: 'agent-tagged', [Symbol.toStringTag]: 'Object' };

  for (const badAgent of [
    new Date(),
    new Map(),
    new Set(),
    strippedMap,
    strippedError,
    crossRealmError,
    argsObj,
    taggedObj,
  ]) {
    assert.throws(() => getAgentRoutingProfileV1(badAgent), TypeError);
    assert.throws(() => getPackRoutingProfilesV1(badAgent), TypeError);
  }

  // Exotic toolPolicy must fail closed to mode: 'unknown'.
  const strippedPolicy = Object.setPrototypeOf(new Map(), null);
  strippedPolicy.mode = 'allow';
  strippedPolicy.tools = ['search'];
  const exoticPolicyProfile = getAgentRoutingProfileV1({
    id: 'exotic-policy-agent',
    toolPolicy: strippedPolicy,
  });
  assert.deepEqual(exoticPolicyProfile.toolPolicySummary, { mode: 'unknown' });

  // Mutating pack.meta.agents.agents length mid-loop must throw TypeError.
  const agents = [{ id: 'a1' }, { id: 'a2' }];
  Object.defineProperty(agents, 0, {
    enumerable: true,
    get() {
      agents.push({ id: 'a3' });
      return { id: 'a1' };
    },
  });
  assert.throws(
    () => getPackRoutingProfilesV1({ meta: { agents: { agents } } }),
    /mutated during profile extraction/i
  );
});
