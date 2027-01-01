import assert from 'node:assert/strict';
import test from 'node:test';
import {
  optimizeMinimumReflexSetV1,
  validateReflexMRSProblemV1,
} from '../dist/optimizer.js';

function makeProblem(overrides = {}) {
  return {
    atoms: [
      { id: 'a', tokenCost: 10, contribution: 2 },
      { id: 'b', tokenCost: 20, contribution: 1 },
    ],
    intercept: 0,
    successThreshold: 0.8,
    ...overrides,
  };
}

test('validateReflexMRSProblemV1 rejects array/inherited problems, -0 costs, sparse arrays, and non-pair interactions', () => {
  assert.doesNotThrow(() => validateReflexMRSProblemV1(makeProblem()));
  const solved = optimizeMinimumReflexSetV1(makeProblem());
  assert.equal(solved.status, 'optimal');
  assert.deepEqual(solved.selectedAtomIds, ['a']);

  assert.throws(
    () => validateReflexMRSProblemV1(Object.assign([], makeProblem())),
    /MRS atoms are required/
  );
  assert.throws(
    () => validateReflexMRSProblemV1(Object.create(makeProblem())),
    /MRS atoms are required/
  );
  assert.throws(
    () => validateReflexMRSProblemV1(makeProblem({ maxTokenCost: -0 })),
    /maxTokenCost/
  );
  assert.throws(
    () => validateReflexMRSProblemV1(makeProblem({ maxSearchAtoms: -0 })),
    /maxSearchAtoms/
  );
  assert.throws(
    () => validateReflexMRSProblemV1(makeProblem({ requiredAtomIds: 'a' })),
    /requiredAtomIds must be an array/
  );
  assert.throws(
    () =>
      validateReflexMRSProblemV1(
        makeProblem({
          interactions: [{ atomIds: ['a', 'b', 'extra'], contribution: 0.5 }],
        })
      ),
    /Invalid MRS interaction/
  );

  const sparseAtoms = [];
  sparseAtoms.length = 1;
  assert.throws(
    () => validateReflexMRSProblemV1(makeProblem({ atoms: sparseAtoms })),
    /atoms must not be sparse/
  );
});
