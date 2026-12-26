import assert from 'node:assert/strict';
import test from 'node:test';
import { assertToolCallAllowed } from '../dist/index.js';

function makeCall(tool) {
  return {
    type: 'tool_call',
    callId: 'call-ws-1',
    tool,
    args: {},
  };
}

const baseAgent = {
  id: 'sec.agent',
  version: 1,
  systemPrompt: ['Policy test'],
  retrievalDefaults: { namespace: ['ops'] },
};

test('assertToolCallAllowed blocks whitespace-padded tool names from bypassing a deny policy', () => {
  const denyAgent = {
    ...baseAgent,
    toolPolicy: { mode: 'deny', tools: ['delete_data'] },
  };

  for (const padded of [
    ' delete_data',
    'delete_data ',
    ' delete_data ',
    '\tdelete_data\n',
    '\u00a0delete_data\u00a0',
  ]) {
    assert.throws(
      () => assertToolCallAllowed(denyAgent, makeCall(padded)),
      /does not allow tool: delete_data/,
      `expected deny policy to block ${JSON.stringify(padded)}`
    );
  }

  assert.doesNotThrow(() =>
    assertToolCallAllowed(denyAgent, makeCall('read_data'))
  );
});

test('assertToolCallAllowed blocks exact and padded calls when deny policy entries carry whitespace', () => {
  const paddedPolicyAgent = {
    ...baseAgent,
    toolPolicy: { mode: 'deny', tools: [' delete_data '] },
  };

  for (const tool of ['delete_data', ' delete_data', 'delete_data\n']) {
    assert.throws(
      () => assertToolCallAllowed(paddedPolicyAgent, makeCall(tool)),
      /does not allow tool: delete_data/,
      `expected padded deny entry to block ${JSON.stringify(tool)}`
    );
  }
});

test('assertToolCallAllowed keeps allow policies strict for whitespace-padded tool names', () => {
  const allowAgent = {
    ...baseAgent,
    toolPolicy: { mode: 'allow', tools: ['read_data'] },
  };

  assert.doesNotThrow(() =>
    assertToolCallAllowed(allowAgent, makeCall('read_data'))
  );
  assert.throws(
    () => assertToolCallAllowed(allowAgent, makeCall(' read_data ')),
    /does not allow tool:/
  );
});
