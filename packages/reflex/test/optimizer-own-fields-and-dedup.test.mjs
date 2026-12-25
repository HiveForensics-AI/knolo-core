import assert from 'node:assert/strict';
import test from 'node:test';
import {
  enumerateReflexMRSSubsetsV1,
  optimizeMinimumReflexSetV1,
  validateReflexMRSProblemV1,
} from '../dist/optimizer.js';

function makeBaseProblem() {
  return {
    atoms: [
      { id: 'a', tokenCost: 10, contribution: 2 },
      { id: 'b', tokenCost: 20, contribution: 1 },
    ],
    intercept: 0,
    successThreshold: 0.8,
  };
}

test('optimizer ignores inherited optional problem and atom fields', () => {
  const atomProto = { requires: ['missing'], conflicts: ['a'] };
  const atomA = Object.assign(Object.create(atomProto), {
    id: 'a',
    tokenCost: 10,
    contribution: 2,
  });
  const atomB = Object.assign(Object.create(atomProto), {
    id: 'b',
    tokenCost: 20,
    contribution: 1,
  });
  const problem = Object.assign(
    Object.create({
      maxSearchAtoms: 0,
      maxTokenCost: 1,
      requiredAtomIds: ['b'],
      interactions: [{ atomIds: ['a', 'b'], contribution: -100 }],
    }),
    {
      atoms: [atomA, atomB],
      intercept: 0,
      successThreshold: 0.8,
    }
  );

  const enumerated = enumerateReflexMRSSubsetsV1(problem);
  assert.equal(enumerated.status, 'complete');
  const solved = optimizeMinimumReflexSetV1(problem);
  assert.equal(solved.status, 'optimal');
  assert.deepEqual(solved.selectedAtomIds, ['a']);
});

test('validateReflexMRSProblemV1 rejects duplicate requiredAtomIds, relations, and unordered interaction pairs', () => {
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        ...makeBaseProblem(),
        requiredAtomIds: ['a', 'a'],
      }),
    /Duplicate MRS required atom/
  );
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        ...makeBaseProblem(),
        atoms: [
          { id: 'a', tokenCost: 10, contribution: 2, requires: ['b', 'b'] },
          { id: 'b', tokenCost: 20, contribution: 1 },
        ],
      }),
    /Duplicate MRS atom requires entry/
  );
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        ...makeBaseProblem(),
        atoms: [
          { id: 'a', tokenCost: 10, contribution: 2, conflicts: ['b', 'b'] },
          { id: 'b', tokenCost: 20, contribution: 1 },
        ],
      }),
    /Duplicate MRS atom conflicts entry/
  );
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        ...makeBaseProblem(),
        interactions: [
          { atomIds: ['a', 'b'], contribution: 0.5 },
          { atomIds: ['b', 'a'], contribution: -0.2 },
        ],
      }),
    /Duplicate MRS interaction pair/
  );
});

test('optimizer tie-breaks atom ID lists element-by-element without NUL-delimiter collisions', () => {
  const solved = optimizeMinimumReflexSetV1({
    atoms: [
      { id: 'a', tokenCost: 5, contribution: 0 },
      { id: 'a\0b', tokenCost: 5, contribution: 0 },
      { id: 'b\0c', tokenCost: 5, contribution: 0 },
      { id: 'c', tokenCost: 5, contribution: 0 },
    ],
    intercept: 0,
    successThreshold: 0.8,
    interactions: [
      { atomIds: ['a', 'b\0c'], contribution: 2 },
      { atomIds: ['a\0b', 'c'], contribution: 2 },
    ],
  });
  assert.equal(solved.status, 'optimal');
  assert.deepEqual(solved.selectedAtomIds, ['a', 'b\0c']);
});
