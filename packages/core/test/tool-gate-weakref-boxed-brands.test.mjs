import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { assertToolCallAllowed } from '../dist/index.js';

function reparentCall(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    type: 'tool_call',
    callId: 'c1',
    tool: 'read',
    args: {},
  });
  return obj;
}

const VALID_AGENT = {
  id: 'agent-1',
  toolPolicy: { mode: 'allow', tools: ['read'] },
};

test('assertToolCallAllowed rejects prototype-stripped WeakRef, FinalizationRegistry, and boxed Symbol/BigInt calls', () => {
  const candidates = [
    reparentCall(new WeakRef({}), Object.prototype),
    reparentCall(new WeakRef({}), null),
    reparentCall(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentCall(new FinalizationRegistry(() => {}), Object.prototype),
    reparentCall(new FinalizationRegistry(() => {}), null),
    reparentCall(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
    reparentCall(Object(Symbol('t')), Object.prototype),
    reparentCall(Object(Symbol('t')), null),
    reparentCall(Object(4n), Object.prototype),
    reparentCall(Object(4n), null),
  ];
  for (const call of candidates) {
    assert.throws(
      () => assertToolCallAllowed(VALID_AGENT, call),
      /tool call must be a valid ToolCallV1 object/i
    );
  }
});
