import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { inspectKarComplexity } from '../dist/experimental/kar/index.js';

function makeValidSessionShape() {
  return {
    graph: { bindings: [] },
    texts: new Map(),
    nodeById: new Map(),
    indexes: {
      relationsByFrom: new Map(),
      bindingsByNode: new Map(),
      bindingsByEvidence: new Map(),
    },
  };
}

function reparentSession(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, makeValidSessionShape());
  return obj;
}

test('inspectKarComplexity rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry sessions', () => {
  const plan = { frontiers: [] };
  const candidates = [
    reparentSession(new WeakRef({}), Object.prototype),
    reparentSession(new WeakRef({}), null),
    reparentSession(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentSession(new FinalizationRegistry(() => {}), Object.prototype),
    reparentSession(new FinalizationRegistry(() => {}), null),
    reparentSession(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
  ];
  for (const session of candidates) {
    const res = inspectKarComplexity(session, plan);
    assert.equal(res.risk, 'unknown');
    assert.equal(res.code, 'KAR_GRAPH_INVALID');
    assert.match(res.note, /not valid/i);
  }
});
