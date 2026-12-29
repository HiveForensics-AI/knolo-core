import assert from 'node:assert/strict';
import test from 'node:test';
import { SCENARIOS, BOUNDS, buildPlan } from '../scenarios.mjs';

test('buildPlan returns fresh requirements, floors, and bounds objects', () => {
  const spec = SCENARIOS[0];
  const originalReq = spec.requirements.F_O.slice();
  const originalFloor = spec.floors.F_O;

  const plan = buildPlan(spec);
  plan.requirements.F_O.push('injected');
  plan.floors.F_O = '999';
  plan.bounds.maxCoverVisits = 1;

  assert.deepEqual(spec.requirements.F_O, originalReq);
  assert.equal(spec.floors.F_O, originalFloor);
  assert.equal(BOUNDS.maxCoverVisits, 10000);

  const plan2 = buildPlan(spec);
  assert.deepEqual(plan2.requirements.F_O, originalReq);
  assert.equal(plan2.floors.F_O, originalFloor);
  assert.equal(plan2.bounds.maxCoverVisits, 10000);
});
