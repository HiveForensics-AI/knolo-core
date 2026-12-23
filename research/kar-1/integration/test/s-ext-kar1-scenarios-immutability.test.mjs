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

  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const strippedExotics = [
    Object.setPrototypeOf(new Error('x'), null),
    Object.setPrototypeOf(new Date(), null),
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(rejected, null),
  ];
  for (const exotic of strippedExotics) {
    assert.throws(
      () => buildPlan(exotic),
      /buildPlan requires a plain scenario spec object/
    );
    assert.throws(
      () => buildPlan(SCENARIOS[0], exotic),
      /buildPlan patch must be a plain object/
    );
  }

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.throws(
    () => buildPlan(revoked.proxy),
    /buildPlan requires a plain scenario spec object/
  );
  assert.throws(
    () => buildPlan(SCENARIOS[0], revoked.proxy),
    /buildPlan patch must be a plain object/
  );
});
