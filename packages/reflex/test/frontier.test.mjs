import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexMRSFrontierV1,
  computeReflexMRSProblemDigestV1,
  enumerateReflexMRSSubsetsV1,
  lookupReflexMRSFrontierV1,
  optimizeMinimumReflexSetV1,
  validateReflexMRSFrontierV1,
} from '../dist/index.js';

function problem() {
  return {
    atoms: [
      { id: 'atom.expensive', tokenCost: 2, contribution: 2 },
      { id: 'atom.cheap', tokenCost: 1, contribution: 1 },
      { id: 'atom.dominated', tokenCost: 3, contribution: -1 },
    ],
    intercept: 0,
    successThreshold: 0.55,
    maxSearchAtoms: 10,
  };
}

test('builds and validates a deterministic MRS Pareto frontier', () => {
  const first = buildReflexMRSFrontierV1(problem());
  const second = buildReflexMRSFrontierV1({
    ...problem(),
    atoms: problem().atoms.slice().reverse(),
  });
  assert.equal(first.frontierDigest, second.frontierDigest);
  assert.equal(first.problemDigest, computeReflexMRSProblemDigestV1(problem()));
  validateReflexMRSFrontierV1(first);
  assert.deepEqual(
    first.entries.map((entry) => entry.selectedAtomIds),
    [['atom.cheap'], ['atom.expensive'], ['atom.cheap', 'atom.expensive']]
  );
  assert.ok(
    first.entries.every(
      (entry) => !entry.selectedAtomIds.includes('atom.dominated')
    )
  );
});

test('frontier lookup matches exhaustive optimization without subset search', () => {
  const candidateProblem = problem();
  const frontier = buildReflexMRSFrontierV1(candidateProblem);
  const optimized = optimizeMinimumReflexSetV1(candidateProblem);
  const lookup = lookupReflexMRSFrontierV1(
    frontier,
    ['atom.cheap', 'atom.expensive'],
    { maxContextAtoms: 2, maxInputTokens: 2 }
  );
  assert.equal(optimized.status, 'optimal');
  assert.deepEqual(lookup?.selectedAtomIds, optimized.selectedAtomIds);
  assert.equal(lookup?.tokenCost, optimized.tokenCost);
  assert.equal(
    lookupReflexMRSFrontierV1(frontier, ['atom.expensive'], {
      maxContextAtoms: 0,
    }),
    null
  );
});

test('rejects tampered frontier contents', () => {
  const frontier = buildReflexMRSFrontierV1(problem());
  const tampered = {
    ...frontier,
    entries: frontier.entries.slice(0, -1),
  };
  assert.throws(() => validateReflexMRSFrontierV1(tampered), /digest mismatch/);
});

test('frontier lookup keeps the optimizer choice when cost and success tie', () => {
  // {atom.a, atom.b} and {atom.c} both cost 2 tokens and reach logit 1.
  const tied = {
    atoms: [
      { id: 'atom.a', tokenCost: 1, contribution: 1.5 },
      { id: 'atom.b', tokenCost: 1, contribution: 1.5 },
      { id: 'atom.c', tokenCost: 2, contribution: 3 },
    ],
    intercept: -2,
    successThreshold: 0.55,
  };
  const ids = tied.atoms.map((atom) => atom.id);
  const frontier = buildReflexMRSFrontierV1(tied);
  validateReflexMRSFrontierV1(frontier);
  const optimized = optimizeMinimumReflexSetV1(tied);
  assert.deepEqual(optimized.selectedAtomIds, ['atom.c']);
  assert.deepEqual(
    lookupReflexMRSFrontierV1(frontier, ids)?.selectedAtomIds,
    optimized.selectedAtomIds
  );
  assert.deepEqual(
    lookupReflexMRSFrontierV1(frontier, ids, { maxContextAtoms: 1 })
      ?.selectedAtomIds,
    ['atom.c']
  );
});

test('frontier keeps smaller selections for atom-count budgets', () => {
  // {atom.c} costs more and is less likely to succeed than {atom.a, atom.b},
  // but it is the only feasible selection with a single atom.
  const problem = {
    atoms: [
      { id: 'atom.a', tokenCost: 1, contribution: 2 },
      { id: 'atom.b', tokenCost: 1, contribution: 2 },
      { id: 'atom.c', tokenCost: 3, contribution: 2.5 },
    ],
    intercept: -2,
    successThreshold: 0.55,
  };
  const ids = problem.atoms.map((atom) => atom.id);
  const frontier = buildReflexMRSFrontierV1(problem);
  validateReflexMRSFrontierV1(frontier);
  assert.deepEqual(
    lookupReflexMRSFrontierV1(frontier, ids)?.selectedAtomIds,
    optimizeMinimumReflexSetV1(problem).selectedAtomIds
  );
  assert.deepEqual(
    lookupReflexMRSFrontierV1(frontier, ids, { maxContextAtoms: 1 })
      ?.selectedAtomIds,
    ['atom.c']
  );
  assert.equal(
    lookupReflexMRSFrontierV1(frontier, ids, {
      maxContextAtoms: 1,
      maxInputTokens: 2,
    }),
    null
  );
});

test('frontier lookup is exact for every token and atom budget', () => {
  const problem = {
    atoms: [
      { id: 'atom.a', tokenCost: 1, contribution: 1 },
      { id: 'atom.b', tokenCost: 2, contribution: 1.5, requires: ['atom.a'] },
      { id: 'atom.c', tokenCost: 2, contribution: 2 },
      { id: 'atom.d', tokenCost: 3, contribution: 2.5, conflicts: ['atom.c'] },
      { id: 'atom.e', tokenCost: 1, contribution: 0.5 },
    ],
    interactions: [{ atomIds: ['atom.a', 'atom.e'], contribution: 0.75 }],
    intercept: -2,
    successThreshold: 0.6,
  };
  const ids = problem.atoms.map((atom) => atom.id);
  const frontier = buildReflexMRSFrontierV1(problem);
  const { subsets } = enumerateReflexMRSSubsetsV1(problem);
  for (
    let maxContextAtoms = 0;
    maxContextAtoms <= ids.length;
    maxContextAtoms++
  ) {
    for (let maxInputTokens = 0; maxInputTokens <= 9; maxInputTokens++) {
      const expected =
        subsets
          .filter(
            (subset) =>
              subset.selectedAtomIds.length <= maxContextAtoms &&
              subset.tokenCost <= maxInputTokens
          )
          .sort(
            (left, right) =>
              left.tokenCost - right.tokenCost ||
              left.selectedAtomIds.length - right.selectedAtomIds.length ||
              right.predictedSuccess - left.predictedSuccess ||
              (left.selectedAtomIds.join('\0') <
              right.selectedAtomIds.join('\0')
                ? -1
                : 1)
          )[0]?.selectedAtomIds ?? null;
      const lookup = lookupReflexMRSFrontierV1(frontier, ids, {
        maxContextAtoms,
        maxInputTokens,
      });
      assert.deepEqual(
        lookup?.selectedAtomIds ?? null,
        expected,
        `maxContextAtoms=${maxContextAtoms} maxInputTokens=${maxInputTokens}`
      );
      if (maxContextAtoms === ids.length) {
        const optimized = optimizeMinimumReflexSetV1({
          ...problem,
          maxTokenCost: maxInputTokens,
        });
        assert.deepEqual(
          lookup?.selectedAtomIds ?? null,
          optimized.status === 'optimal' ? optimized.selectedAtomIds : null
        );
      }
    }
  }
});

test('optimizer and frontier prefer higher success between equal-size, equal-cost selections', () => {
  const problem = {
    atoms: [
      { id: 'atom.a', tokenCost: 1, contribution: 1 },
      { id: 'atom.b', tokenCost: 1, contribution: 2 },
    ],
    intercept: 0,
    successThreshold: 0.55,
  };
  const optimized = optimizeMinimumReflexSetV1(problem);
  assert.deepEqual(optimized.selectedAtomIds, ['atom.b']);
  assert.deepEqual(
    lookupReflexMRSFrontierV1(buildReflexMRSFrontierV1(problem), [
      'atom.a',
      'atom.b',
    ])?.selectedAtomIds,
    optimized.selectedAtomIds
  );
});
