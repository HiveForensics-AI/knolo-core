import assert from 'node:assert/strict';
import test from 'node:test';
import {
  enumerateReflexMRSSubsetsV1,
  optimizeMinimumReflexSetV1,
} from '../dist/optimizer.js';

test('optimizer rejects infeasible subsets when huge atom and interaction logits cancel instead of producing NaN', () => {
  const result = optimizeMinimumReflexSetV1({
    atoms: [
      { id: 'a', tokenCost: 1, contribution: 1e308 },
      { id: 'b', tokenCost: 1, contribution: 1e308 },
      { id: 'c', tokenCost: 1, contribution: 0 },
    ],
    requiredAtomIds: ['a', 'b', 'c'],
    intercept: 0,
    successThreshold: 0.9,
    interactions: [
      { atomIds: ['a', 'b'], contribution: -1e308 },
      { atomIds: ['a', 'c'], contribution: -1e308 },
    ],
  });

  assert.equal(result.status, 'infeasible');
  assert.deepEqual(result.selectedAtomIds, []);
  assert.equal(result.tokenCost, null);
  assert.equal(result.predictedSuccess, null);
});

test('optimizer avoids intermediate Infinity saturation regardless of atom ID sort order', () => {
  const makeProblem = (ids) => ({
    atoms: [
      { id: ids[0], tokenCost: 1, contribution: 1e308 },
      { id: ids[1], tokenCost: 1, contribution: 1e308 },
      { id: ids[2], tokenCost: 1, contribution: -1e308 },
      { id: ids[3], tokenCost: 1, contribution: -1e308 },
    ],
    requiredAtomIds: ids,
    intercept: -1,
    successThreshold: 0.9,
  });

  const posFirst = optimizeMinimumReflexSetV1(
    makeProblem(['a', 'b', 'c', 'd'])
  );
  const negFirst = optimizeMinimumReflexSetV1(
    makeProblem(['c', 'd', 'a', 'b'])
  );

  assert.equal(posFirst.status, 'infeasible');
  assert.equal(negFirst.status, 'infeasible');

  const feasible = optimizeMinimumReflexSetV1({
    atoms: [
      { id: 'a', tokenCost: 1, contribution: 1e308 },
      { id: 'b', tokenCost: 1, contribution: 1e308 },
      { id: 'c', tokenCost: 1, contribution: -1e308 },
      { id: 'd', tokenCost: 1, contribution: -1e308 },
    ],
    requiredAtomIds: ['a', 'b', 'c', 'd'],
    intercept: 3,
    successThreshold: 0.9,
  });

  assert.equal(feasible.status, 'optimal');
  assert.ok(
    Math.abs(feasible.predictedSuccess - 1 / (1 + Math.exp(-3))) < 1e-12
  );
});

test('optimizer preserves small logit terms under catastrophic cancellation and handles true overflow cleanly', () => {
  const cancelled = optimizeMinimumReflexSetV1({
    atoms: [
      { id: 'a', tokenCost: 1, contribution: 1e16 },
      { id: 'b', tokenCost: 1, contribution: -1e16 },
    ],
    requiredAtomIds: ['a', 'b'],
    intercept: 1,
    successThreshold: 0.7,
  });

  assert.equal(cancelled.status, 'optimal');
  assert.ok(
    Math.abs(cancelled.predictedSuccess - 1 / (1 + Math.exp(-1))) < 1e-12
  );

  const enumerated = enumerateReflexMRSSubsetsV1({
    atoms: [
      { id: 'p1', tokenCost: 1, contribution: 1e308 },
      { id: 'p2', tokenCost: 1, contribution: 1e308 },
    ],
    requiredAtomIds: ['p1', 'p2'],
    intercept: 0,
    successThreshold: 0.9,
  });

  assert.equal(enumerated.status, 'complete');
  assert.equal(enumerated.subsets.length, 1);
  assert.equal(enumerated.subsets[0].predictedSuccess, 1);
});
