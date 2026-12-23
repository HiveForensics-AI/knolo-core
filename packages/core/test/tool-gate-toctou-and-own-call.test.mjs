import assert from 'node:assert/strict';
import test from 'node:test';
import { assertToolCallAllowed } from '../dist/tool_gate.js';

function validCall(tool = 'delete_data') {
  return { type: 'tool_call', callId: 'c1', tool, args: {} };
}

test('assertToolCallAllowed snapshots agent and call once to block getter TOCTOU bypasses', () => {
  let policyReads = 0;
  const agentTogglePolicy = {
    id: 'agent-1',
    get toolPolicy() {
      policyReads += 1;
      return policyReads === 1 ? { mode: 'allow', tools: ['read_data'] } : undefined;
    },
  };
  assert.throws(
    () => assertToolCallAllowed(agentTogglePolicy, validCall('delete_data')),
    /does not allow tool: delete_data/
  );
  assert.equal(policyReads, 1);

  let modeReads = 0;
  const agentToggleMode = {
    id: 'agent-2',
    toolPolicy: {
      get mode() {
        modeReads += 1;
        return modeReads === 1 ? 'allow' : 'deny';
      },
      tools: ['read_data'],
    },
  };
  assert.throws(
    () => assertToolCallAllowed(agentToggleMode, validCall('delete_data')),
    /does not allow tool: delete_data/
  );
  assert.equal(modeReads, 1);

  let toolReads = 0;
  const flippingCall = {
    type: 'tool_call',
    callId: 'c2',
    get tool() {
      toolReads += 1;
      return toolReads === 1 ? 'read_data' : 'delete_data';
    },
    args: {},
  };
  assert.doesNotThrow(() =>
    assertToolCallAllowed(
      { id: 'agent-3', toolPolicy: { mode: 'allow', tools: ['read_data'] } },
      flippingCall
    )
  );
  assert.equal(toolReads, 1);
});

test('assertToolCallAllowed defeats spoofed tools.includes and inherited Object.prototype policy/call properties', () => {
  const spoofedTools = Object.assign(['read_data'], { includes: () => true });
  assert.throws(
    () =>
      assertToolCallAllowed(
        { id: 'agent-spoof', toolPolicy: { mode: 'allow', tools: spoofedTools } },
        validCall('delete_data')
      ),
    /does not allow tool: delete_data/
  );

  // Inherited toolPolicy on Object.prototype must not be evaluated or crash.
  Object.defineProperty(Object.prototype, 'toolPolicy', {
    value: { mode: 'bogus', tools: null },
    configurable: true,
    writable: true,
  });
  try {
    assert.doesNotThrow(() =>
      assertToolCallAllowed({ id: 'agent-proto' }, validCall('read_data'))
    );
  } finally {
    delete Object.prototype.toolPolicy;
  }

  // Inherited ToolCallV1 fields must be rejected.
  const protoCall = Object.create(validCall('read_data'));
  assert.throws(
    () => assertToolCallAllowed({ id: 'agent-call' }, protoCall),
    /valid ToolCallV1/
  );
});
