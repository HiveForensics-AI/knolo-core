import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexMRSFrontierV1,
  computeReflexMRSFrontierEntryDigestV1,
  computeReflexMRSProblemDigestV1,
  lookupReflexMRSFrontierV1,
  validateReflexMRSFrontierV1,
} from '../dist/index.js';

function makeProblem() {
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

test('lookupReflexMRSFrontierV1 reads frontier.entries once and prevents TOCTOU entry forgery', () => {
  const valid = buildReflexMRSFrontierV1(makeProblem());
  let entryReads = 0;
  const forgedEntry = {
    selectedAtomIds: ['atom.forged'],
    tokenCost: 0,
    predictedSuccess: 1,
  };
  const getterFrontier = {
    ...valid,
    get entries() {
      entryReads += 1;
      return entryReads === 1 ? valid.entries : [forgedEntry];
    },
  };

  const selected = lookupReflexMRSFrontierV1(getterFrontier, [
    'atom.cheap',
    'atom.expensive',
    'atom.forged',
  ]);
  assert.equal(entryReads, 1);
  assert.deepEqual(selected?.selectedAtomIds, ['atom.cheap']);
});

test('buildReflexMRSFrontierV1 and computeReflexMRSProblemDigestV1 read problem getters once (no multi-pass TOCTOU)', () => {
  const base = makeProblem();
  let atomsReads = 0;
  let thresholdReads = 0;
  const getterProblem = {
    intercept: base.intercept,
    maxSearchAtoms: base.maxSearchAtoms,
    get atoms() {
      atomsReads += 1;
      return atomsReads === 1
        ? base.atoms
        : [{ id: 'atom.forged', tokenCost: 0, contribution: 10 }];
    },
    get successThreshold() {
      thresholdReads += 1;
      return thresholdReads === 1 ? base.successThreshold : 0.99;
    },
  };

  const built = buildReflexMRSFrontierV1(getterProblem);
  assert.equal(atomsReads, 1);
  assert.equal(thresholdReads, 1);
  assert.equal(built.problemDigest, computeReflexMRSProblemDigestV1(base));
  assert.deepEqual(built.candidateAtomIds, ['atom.cheap', 'atom.expensive']);
  validateReflexMRSFrontierV1(built);

  let digestReads = 0;
  const getterForDigest = {
    ...base,
    get successThreshold() {
      digestReads += 1;
      return digestReads === 1 ? base.successThreshold : 0.95;
    },
  };
  assert.equal(
    computeReflexMRSProblemDigestV1(getterForDigest),
    built.problemDigest
  );
  assert.equal(digestReads, 1);
});

test('computeReflexMRSFrontierEntryDigestV1 validates entry structure, metrics, and dense atom IDs', () => {
  const valid = buildReflexMRSFrontierV1(makeProblem()).entries[0];
  assert.match(
    computeReflexMRSFrontierEntryDigestV1(valid),
    /^sha256-[0-9a-f]{64}$/
  );

  const sparseIds = ['atom.cheap'];
  sparseIds.length = 2;
  for (const bad of [
    null,
    [],
    new Date(),
    Object.setPrototypeOf(new Date(), null),
    Object.create(valid),
    { ...valid, extra: 1 },
    { ...valid, selectedAtomIds: sparseIds },
    { ...valid, selectedAtomIds: ['atom.cheap', 'atom.cheap'] },
    { ...valid, tokenCost: -0 },
    { ...valid, tokenCost: -1 },
    { ...valid, predictedSuccess: -0 },
    { ...valid, predictedSuccess: 1.5 },
  ]) {
    assert.throws(() => computeReflexMRSFrontierEntryDigestV1(bad));
  }
});

test('frontier validators and lookup reject built-ins, arguments objects, and prototype-stripped built-ins', () => {
  const valid = buildReflexMRSFrontierV1(makeProblem());
  const strippedDate = Object.setPrototypeOf(new Date(), null);
  Object.assign(strippedDate, valid);

  assert.throws(
    () => validateReflexMRSFrontierV1(strippedDate),
    /Invalid Reflex MRS frontier schema/
  );
  assert.throws(
    () => lookupReflexMRSFrontierV1(valid, ['atom.cheap'], new Date()),
    /lookup options must be an object/
  );
  assert.throws(
    () =>
      lookupReflexMRSFrontierV1(
        valid,
        ['atom.cheap'],
        Object.setPrototypeOf(new Map(), null)
      ),
    /lookup options must be an object/
  );

  (function checkArgumentsObject() {
    assert.throws(
      () => lookupReflexMRSFrontierV1(valid, ['atom.cheap'], arguments),
      /lookup options must be an object/
    );
  })();
});

function revoked(target) {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
}

test('frontier entry points reject revoked proxies and stripped weak built-ins without a raw TypeError', () => {
  const frontier = buildReflexMRSFrontierV1(makeProblem());
  const stripped = [new WeakRef({}), new FinalizationRegistry(() => {})].map(
    (value) =>
      Object.assign(Object.setPrototypeOf(value, Object.prototype), frontier)
  );
  const calls = [
    () => validateReflexMRSFrontierV1(revoked({})),
    () => validateReflexMRSFrontierV1({ ...frontier, entries: revoked([]) }),
    () => buildReflexMRSFrontierV1(revoked({})),
    () => buildReflexMRSFrontierV1({ ...makeProblem(), atoms: revoked([]) }),
    ...stripped.map((value) => () => validateReflexMRSFrontierV1(value)),
  ];
  for (const call of calls) {
    assert.throws(call, (err) => !/revoked/i.test(err.message));
  }
});
