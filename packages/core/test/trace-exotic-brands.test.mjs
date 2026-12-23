import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { createTrace } from '../dist/index.js';

function reparentEvent(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    type: 'run.completed',
    ts: '2026-12-23T00:00:00Z',
    agentId: 'agent-1',
    status: 'ok',
  });
  return obj;
}

test('createTrace().push rejects prototype-stripped and cross-realm exotic built-ins', () => {
  const trace = createTrace();
  const candidates = [
    reparentEvent(new Date(), Object.prototype),
    reparentEvent(new Map(), null),
    reparentEvent(new WeakRef({}), Object.prototype),
    reparentEvent(new FinalizationRegistry(() => {}), null),
    reparentEvent(vm.runInNewContext('new Date()'), Object.prototype),
    reparentEvent(Object(Symbol('t')), Object.prototype),
    reparentEvent(Object(1n), null),
    reparentEvent(new Error('boom'), Object.prototype),
  ];
  for (const event of candidates) {
    assert.throws(
      () => trace.push(event),
      /Trace event must be a plain object/i
    );
  }
});
