import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { isToolCallV1 } from '../dist/index.js';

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

test('isToolCallV1 rejects prototype-stripped WeakRef, FinalizationRegistry, and boxed Symbol/BigInt', () => {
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
    reparentCall(Object(1n), Object.prototype),
    reparentCall(Object(1n), null),
  ];
  for (const call of candidates) {
    assert.equal(isToolCallV1(call), false);
  }
});
