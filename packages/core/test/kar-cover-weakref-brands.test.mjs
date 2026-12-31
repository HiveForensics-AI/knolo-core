import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { inspectCoverShape } from '../dist/experimental/kar/cover.js';

function reparentPlan(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    frontiers: ['F_S'],
    bounds: { cardinalityBound: 2, maxCoverVisits: 10 },
  });
  return obj;
}

test('inspectCoverShape rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry plans', () => {
  const candidates = [
    reparentPlan(new WeakRef({}), Object.prototype),
    reparentPlan(new WeakRef({}), null),
    reparentPlan(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentPlan(new FinalizationRegistry(() => {}), Object.prototype),
    reparentPlan(new FinalizationRegistry(() => {}), null),
    reparentPlan(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
  ];
  for (const plan of candidates) {
    assert.throws(
      () => inspectCoverShape(plan, [], new Map()),
      (err) =>
        err instanceof TypeError &&
        /plan must be a plain object/i.test(err.message)
    );
  }
});
