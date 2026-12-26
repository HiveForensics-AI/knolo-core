import assert from 'node:assert/strict';
import test from 'node:test';
import {
  enumerateReflexMRSSubsetsV1,
  optimizeMinimumReflexSetV1,
  validateReflexMRSProblemV1,
} from '../dist/optimizer.js';

test('optimizer reads problem, atom, and interaction properties at most once (TOCTOU getter defense)', () => {
  const counts = {
    atoms: 0,
    intercept: 0,
    successThreshold: 0,
    maxSearchAtoms: 0,
    maxTokenCost: 0,
    requiredAtomIds: 0,
    interactions: 0,
    atomId: 0,
    atomCost: 0,
    atomContrib: 0,
    atomRequires: 0,
    atomConflicts: 0,
    interactionAtomIds: 0,
    interactionFirstId: 0,
    interactionSecondId: 0,
    interactionContrib: 0,
  };

  const interactionAtomIdsProxy = new Proxy(['a', 'b'], {
    get(target, prop, receiver) {
      if (prop === '0') {
        counts.interactionFirstId += 1;
        return counts.interactionFirstId === 1 ? 'a' : 'tampered';
      }
      if (prop === '1') {
        counts.interactionSecondId += 1;
        return counts.interactionSecondId === 1 ? 'b' : 'tampered';
      }
      return Reflect.get(target, prop, receiver);
    },
  });

  const atomA = {
    get id() {
      counts.atomId += 1;
      return counts.atomId === 1 ? 'a' : '';
    },
    get tokenCost() {
      counts.atomCost += 1;
      return counts.atomCost === 1 ? 2 : -100;
    },
    get contribution() {
      counts.atomContrib += 1;
      return counts.atomContrib === 1 ? 2 : Number.NaN;
    },
    get requires() {
      counts.atomRequires += 1;
      return counts.atomRequires === 1 ? [] : ['missing'];
    },
    get conflicts() {
      counts.atomConflicts += 1;
      return counts.atomConflicts === 1 ? [] : ['a'];
    },
  };
  const atomB = { id: 'b', tokenCost: 3, contribution: 1 };

  const interaction = {
    get atomIds() {
      counts.interactionAtomIds += 1;
      return counts.interactionAtomIds === 1
        ? interactionAtomIdsProxy
        : ['missing', 'other'];
    },
    get contribution() {
      counts.interactionContrib += 1;
      return counts.interactionContrib === 1 ? 1.5 : Number.NaN;
    },
  };

  const problem = {
    get atoms() {
      counts.atoms += 1;
      return counts.atoms === 1
        ? [atomA, atomB]
        : [{ id: 'bad', tokenCost: -5, contribution: 100 }];
    },
    get intercept() {
      counts.intercept += 1;
      return counts.intercept === 1 ? 0 : -1000;
    },
    get successThreshold() {
      counts.successThreshold += 1;
      return counts.successThreshold === 1 ? 0.8 : Number.NaN;
    },
    get maxSearchAtoms() {
      counts.maxSearchAtoms += 1;
      return counts.maxSearchAtoms === 1 ? 5 : 0;
    },
    get maxTokenCost() {
      counts.maxTokenCost += 1;
      return counts.maxTokenCost === 1 ? 10 : 0;
    },
    get requiredAtomIds() {
      counts.requiredAtomIds += 1;
      return counts.requiredAtomIds === 1 ? ['a'] : ['missing'];
    },
    get interactions() {
      counts.interactions += 1;
      return counts.interactions === 1 ? [interaction] : [];
    },
  };

  const solved = optimizeMinimumReflexSetV1(problem);
  assert.equal(solved.status, 'optimal');
  assert.deepEqual(solved.selectedAtomIds, ['a']);
  assert.equal(solved.tokenCost, 2);
  assert.equal(solved.threshold, 0.8);
  assert.deepEqual(counts, {
    atoms: 1,
    intercept: 1,
    successThreshold: 1,
    maxSearchAtoms: 1,
    maxTokenCost: 1,
    requiredAtomIds: 1,
    interactions: 1,
    atomId: 1,
    atomCost: 1,
    atomContrib: 1,
    atomRequires: 1,
    atomConflicts: 1,
    interactionAtomIds: 1,
    interactionFirstId: 1,
    interactionSecondId: 1,
    interactionContrib: 1,
  });

  // Also verify validateReflexMRSProblemV1 and enumerateReflexMRSSubsetsV1 read once per call.
  let validateReads = 0;
  validateReflexMRSProblemV1({
    get atoms() {
      validateReads += 1;
      return validateReads === 1
        ? [{ id: 'x', tokenCost: 1, contribution: 2 }]
        : [{ id: 'y', tokenCost: -1, contribution: 2 }];
    },
    intercept: 0,
    successThreshold: 0.5,
  });
  assert.equal(validateReads, 1);

  let enumerateReads = 0;
  const enumerated = enumerateReflexMRSSubsetsV1({
    get atoms() {
      enumerateReads += 1;
      return enumerateReads === 1
        ? [{ id: 'x', tokenCost: 1, contribution: 2 }]
        : [{ id: 'y', tokenCost: -1, contribution: 2 }];
    },
    intercept: 0,
    successThreshold: 0.5,
  });
  assert.equal(enumerateReads, 1);
  assert.equal(enumerated.status, 'complete');
  assert.equal(enumerated.subsets.length, 2);
});

test('optimizer snapshots arrays against mid-validation mutation, -0 Proxy lengths, and huge sparse arrays', () => {
  const atoms = [{ id: 'a', tokenCost: 1, contribution: 3 }];
  const mutatingProblem = {
    atoms,
    intercept: 0,
    successThreshold: 0.5,
    get requiredAtomIds() {
      // Mutating caller atoms mid-validation must not inject unvalidated negative-cost atoms.
      atoms.push({ id: 'injected', tokenCost: -10, contribution: 100 });
      return ['a'];
    },
  };
  const solved = optimizeMinimumReflexSetV1(mutatingProblem);
  assert.equal(solved.status, 'optimal');
  assert.deepEqual(solved.selectedAtomIds, ['a']);
  assert.equal(solved.tokenCost, 1);

  const negZeroAtomsProxy = new Proxy(
    [{ id: 'bad', tokenCost: -1, contribution: 1 }],
    {
      get(target, prop, receiver) {
        if (prop === 'length') return -0;
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        atoms: negZeroAtomsProxy,
        intercept: 0,
        successThreshold: 0.5,
      }),
    /MRS atoms are required/
  );

  const hugeSparseAtoms = [];
  hugeSparseAtoms.length = 1_000_000_000;
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        atoms: hugeSparseAtoms,
        intercept: 0,
        successThreshold: 0.5,
      }),
    /MRS atoms must not be sparse/
  );

  let interactionLenReads = 0;
  const unstablePairProxy = new Proxy(['a', 'b'], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        interactionLenReads += 1;
        return interactionLenReads === 1 ? 2 : 3;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      validateReflexMRSProblemV1({
        atoms: [
          { id: 'a', tokenCost: 1, contribution: 2 },
          { id: 'b', tokenCost: 1, contribution: 2 },
        ],
        intercept: 0,
        successThreshold: 0.5,
        interactions: [{ atomIds: unstablePairProxy, contribution: 1 }],
      }),
    /Invalid MRS interaction/
  );
});
