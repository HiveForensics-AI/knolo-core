import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexMRSFrontierV1,
  lookupReflexMRSFrontierV1,
  validateReflexMRSFrontierV1,
} from '../dist/index.js';

function baseProblem() {
  return {
    atoms: [
      { id: 'atom.expensive', tokenCost: 2, contribution: 2 },
      { id: 'atom.cheap', tokenCost: 1, contribution: 1 },
    ],
    intercept: 0,
    successThreshold: 0.55,
    maxSearchAtoms: 10,
  };
}

test('validateReflexMRSFrontierV1 rejects non-string digests, inherited fields, and reordered duplicate subsets', () => {
  const frontier = buildReflexMRSFrontierV1(baseProblem());

  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        problemDigest: { toString: () => frontier.problemDigest },
      }),
    /Invalid Reflex frontier problemDigest/
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        frontierDigest: { toString: () => frontier.frontierDigest },
      }),
    /Invalid Reflex frontier frontierDigest/
  );

  const inherited = Object.create(frontier);
  assert.throws(
    () => validateReflexMRSFrontierV1(inherited),
    /Invalid Reflex MRS frontier schema/
  );

  const twoAtomEntry = frontier.entries.find(
    (entry) => entry.selectedAtomIds.length === 2
  );
  assert.ok(twoAtomEntry);
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [
          ...frontier.entries,
          {
            ...twoAtomEntry,
            selectedAtomIds: twoAtomEntry.selectedAtomIds.slice().reverse(),
          },
        ],
      }),
    /Duplicate Reflex frontier entry/
  );
});

test('lookupReflexMRSFrontierV1 rejects malformed options, non-string candidates, and unsafe integers while ignoring inherited options', () => {
  const frontier = buildReflexMRSFrontierV1(baseProblem());

  assert.throws(
    () => lookupReflexMRSFrontierV1(frontier, ['atom.cheap', 123]),
    /lookup candidates must be unique/
  );
  assert.throws(
    () => lookupReflexMRSFrontierV1(frontier, ['atom.cheap', '   ']),
    /lookup candidates must be unique/
  );
  assert.throws(
    () => lookupReflexMRSFrontierV1(frontier, ['atom.cheap'], null),
    /lookup options must be an object/
  );
  assert.throws(
    () => lookupReflexMRSFrontierV1(frontier, ['atom.cheap'], []),
    /lookup options must be an object/
  );
  assert.throws(
    () =>
      lookupReflexMRSFrontierV1(frontier, ['atom.cheap'], {
        unknownLimit: 1,
      }),
    /Unknown Reflex frontier lookup option/
  );
  assert.throws(
    () =>
      lookupReflexMRSFrontierV1(frontier, ['atom.cheap'], {
        maxInputTokens: 1e30,
      }),
    /non-negative safe integer/
  );

  // Inherited prototype options must be ignored rather than silently constraining lookup.
  const inheritedOptions = Object.create({ maxContextAtoms: 0 });
  const selected = lookupReflexMRSFrontierV1(
    frontier,
    ['atom.cheap', 'atom.expensive'],
    inheritedOptions
  );
  assert.deepEqual(selected?.selectedAtomIds, ['atom.cheap']);
});

test('validateReflexMRSFrontierV1 rejects sparse arrays, -0 metrics, and avoids NUL collisions', () => {
  const frontier = buildReflexMRSFrontierV1(baseProblem());

  const sparseCandidates = ['atom.cheap'];
  sparseCandidates.length = 2;
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        candidateAtomIds: sparseCandidates,
      }),
    /Invalid Reflex frontier candidateAtomIds/
  );

  const sparseSelected = ['atom.cheap'];
  sparseSelected.length = 2;
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [{ ...frontier.entries[0], selectedAtomIds: sparseSelected }],
      }),
    /Invalid Reflex frontier entry atom IDs/
  );

  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [{ ...frontier.entries[0], tokenCost: -0 }],
      }),
    /Invalid Reflex frontier entry metrics/
  );

  const sparseLookup = ['atom.cheap'];
  sparseLookup.length = 2;
  assert.throws(
    () => lookupReflexMRSFrontierV1(frontier, sparseLookup),
    /lookup candidates must be unique/
  );

  assert.throws(
    () =>
      lookupReflexMRSFrontierV1(frontier, ['atom.cheap'], {
        maxInputTokens: -0,
      }),
    /non-negative safe integer/
  );

  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        candidateAtomIds: ['a\0b', 'c', 'a', 'b\0c'],
        requiredAtomIds: [],
        entries: [
          {
            selectedAtomIds: ['a\0b', 'c'],
            tokenCost: 2,
            predictedSuccess: 0.9,
          },
          {
            selectedAtomIds: ['a', 'b\0c'],
            tokenCost: 3,
            predictedSuccess: 0.9,
          },
        ],
      }),
    /Reflex frontier digest mismatch/
  );
});
