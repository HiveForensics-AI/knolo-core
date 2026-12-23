import assert from 'node:assert/strict';
import test from 'node:test';
import { BOUNDS, SCENARIOS, buildPlan } from '../scenarios.mjs';

test('BOUNDS and SCENARIOS are frozen and buildPlan returns isolated clones', () => {
  assert.equal(Object.isFrozen(BOUNDS), true);
  assert.equal(Object.isFrozen(SCENARIOS), true);
  assert.equal(Object.isFrozen(SCENARIOS[0].requirements.F_A), true);

  const planA = buildPlan(SCENARIOS[0]);
  const planB = buildPlan(SCENARIOS[0]);
  planA.bounds.maxCoverVisits = 1;
  planA.requirements.F_A.push('mutated');
  planA.frontierMap.extra = 'F_A';
  planA.floors.F_A = '1';

  assert.equal(BOUNDS.maxCoverVisits, 10000);
  assert.equal(planB.bounds.maxCoverVisits, 10000);
  assert.deepEqual(planB.requirements.F_A, []);
  assert.equal('extra' in planB.frontierMap, false);
  assert.equal(planB.floors.F_A, '0');

  assert.throws(() => buildPlan(null), TypeError);
  assert.throws(() => buildPlan(SCENARIOS[0], null), TypeError);
  assert.throws(() => buildPlan(SCENARIOS[0], []), TypeError);
});
