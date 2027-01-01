import assert from 'node:assert/strict';
import test from 'node:test';
import { assertToolCallAllowed } from '../dist/index.js';

const validCall = {
  type: 'tool_call',
  callId: 'call-1',
  tool: 'delete_data',
  args: {},
};

const baseAgent = {
  id: 'sec.agent',
  version: 1,
  systemPrompt: ['Policy test'],
  retrievalDefaults: { namespace: ['ops'] },
};

test('assertToolCallAllowed fails closed on unknown toolPolicy modes instead of falling back to deny-list allow', () => {
  for (const badMode of ['ALLOW', 'block', '', null, undefined, 123]) {
    const agent = {
      ...baseAgent,
      toolPolicy: { mode: badMode, tools: ['read_data'] },
    };
    assert.throws(
      () => assertToolCallAllowed(agent, validCall),
      /toolPolicy.mode must be 'allow' or 'deny'/i,
    );
  }
});

test('assertToolCallAllowed rejects malformed agents, non-plain policies, and sparse or non-string tool lists', () => {
  for (const badAgent of [null, undefined, [], { ...baseAgent, id: '   ' }, Object.create(baseAgent)]) {
    assert.throws(() => assertToolCallAllowed(badAgent, validCall), /valid AgentDefinitionV1/i);
  }
  assert.throws(
    () => assertToolCallAllowed({ ...baseAgent, toolPolicy: null }, validCall),
    /toolPolicy must be a plain object/i,
  );
  assert.throws(
    () => assertToolCallAllowed({ ...baseAgent, toolPolicy: { mode: 'allow', tools: 'read_data' } }, validCall),
    /toolPolicy.tools must be an array/i,
  );
  const sparseTools = new Array(1);
  assert.throws(
    () => assertToolCallAllowed({ ...baseAgent, toolPolicy: { mode: 'deny', tools: sparseTools } }, validCall),
    /only non-empty strings/i,
  );
  assert.throws(
    () => assertToolCallAllowed({ ...baseAgent, toolPolicy: { mode: 'deny', tools: ['  '] } }, validCall),
    /only non-empty strings/i,
  );

  // Valid allow/deny/no-policy behavior remains intact.
  assert.doesNotThrow(() => assertToolCallAllowed(baseAgent, validCall));
  assert.doesNotThrow(() =>
    assertToolCallAllowed({ ...baseAgent, toolPolicy: { mode: 'allow', tools: ['delete_data'] } }, validCall),
  );
  assert.throws(
    () => assertToolCallAllowed({ ...baseAgent, toolPolicy: { mode: 'deny', tools: ['delete_data'] } }, validCall),
    /does not allow tool: delete_data/,
  );
});
