import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { closeFrontiers } from '../dist/experimental/kar/closure.js';

function reparentGraph(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, { nodes: [], relations: [], bindings: [] });
  return obj;
}

test('closeFrontiers rejects prototype-stripped and cross-realm exotic built-ins', () => {
  const plan = {
    bounds: { maxEvidenceBindings: 1, maxAnchorNodes: 1, maxClosureNodes: 1 },
  };
  const candidates = [
    reparentGraph(new Date(), Object.prototype),
    reparentGraph(new Map(), null),
    reparentGraph(new WeakRef({}), Object.prototype),
    reparentGraph(new FinalizationRegistry(() => {}), null),
    reparentGraph(vm.runInNewContext('new Set()'), Object.prototype),
    reparentGraph(Object(Symbol('g')), Object.prototype),
    reparentGraph(Object(1n), null),
    reparentGraph(new Error('e'), Object.prototype),
  ];
  for (const graph of candidates) {
    assert.throws(
      () => closeFrontiers(graph, plan, []),
      /graph must be a plain object/i
    );
  }
});
