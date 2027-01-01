import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { getAgentRoutingProfileV1 } from '../dist/index.js';

function reparentAgent(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { id: 'agent-1', version: 1 });
  return obj;
}

test('getAgentRoutingProfileV1 rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry', () => {
  const candidates = [
    reparentAgent(new WeakRef({}), Object.prototype),
    reparentAgent(new WeakRef({}), null),
    reparentAgent(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentAgent(new FinalizationRegistry(() => {}), Object.prototype),
    reparentAgent(new FinalizationRegistry(() => {}), null),
    reparentAgent(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
  ];
  for (const agent of candidates) {
    assert.throws(
      () => getAgentRoutingProfileV1(agent),
      /Agent definition must be an object/i
    );
  }
});
