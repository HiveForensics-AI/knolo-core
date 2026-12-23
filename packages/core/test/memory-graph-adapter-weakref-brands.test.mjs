import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { memoryToClaimOps } from '../dist/memory/graph_adapter.js';

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('memoryToClaimOps rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry inputs', () => {
  const valid = {
    version: 1,
    id: 'mem_1',
    kind: 'note',
    text: 'Check invariants',
    labels: [],
    ts: 10,
    actor: 'alice',
    links: [],
  };
  const exotics = [
    reparent(new WeakRef({}), Object.prototype, valid),
    reparent(new WeakRef({}), null, valid),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, valid),
    reparent(new FinalizationRegistry(() => {}), null, valid),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      valid
    ),
    Object.assign(
      vm.runInNewContext(
        'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
      ),
      valid
    ),
  ];
  for (const exotic of exotics) {
    assert.throws(() => memoryToClaimOps(exotic), /plain object/i);
  }
});
