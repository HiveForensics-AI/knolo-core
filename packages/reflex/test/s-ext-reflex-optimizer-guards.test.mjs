import assert from 'node:assert/strict';
import test from 'node:test';
import {
  enumerateReflexMRSSubsetsV1,
  optimizeMinimumReflexSetV1,
  validateReflexMRSProblemV1,
} from '../dist/optimizer.js';

const baseFields = {
  atoms: [{ id: 'a', tokenCost: 5, contribution: 2 }],
  intercept: 0,
  successThreshold: 0.7,
};

test('optimizer rejects exotic, prototype-stripped, and tag-spoofed built-ins for problem, atoms, and interactions', () => {
  const strippedErr = Object.assign(new Error('x'), baseFields);
  Object.setPrototypeOf(strippedErr, null);
  const tagSpoofedErr = Object.assign(new Error('x'), baseFields, {
    [Symbol.toStringTag]: 'Object',
  });
  const reparentedDate = Object.assign(new Date(), baseFields);
  Object.setPrototypeOf(reparentedDate, Object.prototype);
  const fakeArgs = (function () {
    return Object.assign(arguments, baseFields);
  })();
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  for (const bad of [
    strippedErr,
    tagSpoofedErr,
    reparentedDate,
    fakeArgs,
    Object.assign(Object.setPrototypeOf(new WeakRef({}), null), baseFields),
    Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      baseFields
    ),
    Object.assign(Object.setPrototypeOf(Promise.resolve(), null), baseFields),
    Object.assign(Object.setPrototypeOf(rejected, null), baseFields),
    revoked.proxy,
  ]) {
    assert.throws(
      () => validateReflexMRSProblemV1(bad),
      /MRS atoms are required/
    );
    assert.throws(
      () => optimizeMinimumReflexSetV1(bad),
      /MRS atoms are required/
    );
  }
  assert.throws(
    () => validateReflexMRSProblemV1({ ...baseFields, atoms: revoked.proxy }),
    /MRS atoms are required/
  );
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        ...baseFields,
        requiredAtomIds: revoked.proxy,
      }),
    /MRS requiredAtomIds must be an array/
  );
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        ...baseFields,
        interactions: revoked.proxy,
      }),
    /MRS interactions must be an array/
  );

  const exoticAtom = Object.assign(new Map(), {
    id: 'a',
    tokenCost: 5,
    contribution: 2,
  });
  Object.setPrototypeOf(exoticAtom, Object.prototype);
  assert.throws(
    () => validateReflexMRSProblemV1({ ...baseFields, atoms: [exoticAtom] }),
    /MRS atom must be an object/
  );

  const exoticInteraction = Object.assign(new Set(), {
    atomIds: ['a', 'b'],
    contribution: 1,
  });
  Object.setPrototypeOf(exoticInteraction, Object.prototype);
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        atoms: [
          { id: 'a', tokenCost: 5, contribution: 2 },
          { id: 'b', tokenCost: 5, contribution: 2 },
        ],
        intercept: 0,
        successThreshold: 0.7,
        interactions: [exoticInteraction],
      }),
    /Invalid MRS interaction/
  );
});

test('optimizer reads problem and atom getters exactly once (closing TOCTOU across 2^N subset enumeration)', () => {
  let thresholdReads = 0;
  let tokenCostReads = 0;
  let maxCostReads = 0;
  const atomA = {
    id: 'a',
    get tokenCost() {
      tokenCostReads += 1;
      return tokenCostReads === 1 ? 10 : Number.NaN;
    },
    contribution: 2,
  };
  const problem = {
    atoms: [atomA, { id: 'b', tokenCost: 20, contribution: 1 }],
    intercept: 0,
    get successThreshold() {
      thresholdReads += 1;
      return thresholdReads === 1 ? 0.8 : 0.99999;
    },
    get maxTokenCost() {
      maxCostReads += 1;
      return maxCostReads === 1 ? 15 : 0;
    },
  };

  const result = optimizeMinimumReflexSetV1(problem);
  assert.equal(result.status, 'optimal');
  assert.deepEqual(result.selectedAtomIds, ['a']);
  assert.equal(result.threshold, 0.8);
  assert.equal(thresholdReads, 1);
  assert.equal(tokenCostReads, 1);
  assert.equal(maxCostReads, 1);

  let enumReads = 0;
  const enumProblem = {
    atoms: [{ id: 'a', tokenCost: 10, contribution: 2 }],
    get intercept() {
      enumReads += 1;
      return enumReads === 1 ? 0 : -1000;
    },
    successThreshold: 0.8,
  };
  const enumerated = enumerateReflexMRSSubsetsV1(enumProblem);
  assert.equal(enumerated.subsets.length, 1);
  assert.equal(enumReads, 1);
});
