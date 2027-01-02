import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildReflexMRSFrontierV1,
  lookupReflexMRSFrontierV1,
  validateReflexMRSFrontierV1,
} from '../dist/index.js';

function makeFrontier() {
  return buildReflexMRSFrontierV1({
    atoms: [
      { id: 'a1', tokenCost: 10, contribution: 2.0 },
      { id: 'a2', tokenCost: 20, contribution: 1.5 },
    ],
    requiredAtomIds: ['a1'],
    intercept: 0,
    successThreshold: 0.7,
  });
}

test('validateReflexMRSFrontierV1 and lookupReflexMRSFrontierV1 name which field or entry failed', () => {
  const frontier = makeFrontier();

  assert.throws(
    () => validateReflexMRSFrontierV1(null),
    /Invalid Reflex MRS frontier schema\. frontier must be an object\./
  );
  assert.throws(
    () => validateReflexMRSFrontierV1({ ...frontier, schema: 'wrong' }),
    /Invalid Reflex MRS frontier schema\. schema must be "knolo\.reflex\.mrs-frontier\/v1"\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        candidateAtomIds: ['a1', ''],
      }),
    /Invalid Reflex frontier candidateAtomIds\. candidateAtomIds\[1\] must be a non-empty string\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        candidateAtomIds: ['a1', 'a1'],
      }),
    /Duplicate Reflex frontier candidateAtomIds\. candidateAtomIds\[1\] \(a1\) is duplicated\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        requiredAtomIds: ['missing-atom'],
      }),
    /Reflex frontier required atom is not a candidate\. requiredAtomIds\[0\] \(missing-atom\) is not in candidateAtomIds\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        problemDigest: 'bad',
      }),
    /Invalid Reflex frontier problemDigest\. problemDigest must be a sha256 digest\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        frontierDigest: 'bad',
      }),
    /Invalid Reflex frontier frontierDigest\. frontierDigest must be a sha256 digest\./
  );

  // Entry-level diagnostics
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [null],
      }),
    /Invalid Reflex frontier entry\. entries\[0\] must be an object with selectedAtomIds\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [
          { ...frontier.entries[0], selectedAtomIds: ['a1', 'unknown'] },
        ],
      }),
    /Invalid Reflex frontier entry atom IDs\. entries\[0\]\.selectedAtomIds\[1\] \(unknown\) is not in candidateAtomIds\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [{ ...frontier.entries[0], selectedAtomIds: ['a1', 'a1'] }],
      }),
    /Invalid Reflex frontier entry atom IDs\. entries\[0\]\.selectedAtomIds\[1\] \(a1\) is duplicated\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [{ ...frontier.entries[0], tokenCost: -5 }],
      }),
    /Invalid Reflex frontier entry metrics\. entries\[0\]\.tokenCost must be a non-negative finite number \(not -0\)\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [{ ...frontier.entries[0], predictedSuccess: 0.2 }],
      }),
    /Invalid Reflex frontier entry metrics\. entries\[0\]\.predictedSuccess \(0\.2\) is below threshold \(0\.7\)\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [{ ...frontier.entries[0], selectedAtomIds: ['a2'] }],
      }),
    /Reflex frontier entry omits a required atom\. entries\[0\] is missing required atom a1\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [frontier.entries[0], { ...frontier.entries[0] }],
      }),
    /Duplicate Reflex frontier entry\. entries\[1\] repeats an earlier atom set\./
  );

  // Lookup candidates diagnostics
  assert.throws(
    () => lookupReflexMRSFrontierV1(frontier, 'not-array'),
    /Reflex frontier lookup candidates must be unique\. candidateAtomIds must be an array\./
  );
  assert.throws(
    () => lookupReflexMRSFrontierV1(frontier, ['a1', 'a1']),
    /Reflex frontier lookup candidates must be unique\. candidateAtomIds\[1\] \(a1\) is duplicated\./
  );
});

test('validateReflexMRSFrontierV1 and lookupReflexMRSFrontierV1 fail closed on revoked proxies and throwing traps', () => {
  const frontier = makeFrontier();
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  const revokedArr = Proxy.revocable([], {});
  revokedArr.revoke();

  assert.throws(
    () => validateReflexMRSFrontierV1(revokedObj.proxy),
    /Invalid Reflex MRS frontier schema\. frontier must be an object\./
  );
  const throwingSchema = {
    ...frontier,
    get schema() {
      throw new TypeError('schema-boom');
    },
  };
  assert.throws(
    () => validateReflexMRSFrontierV1(throwingSchema),
    /Invalid Reflex MRS frontier schema\. schema must be "knolo\.reflex\.mrs-frontier\/v1"\./
  );
  const throwingOwnKeys = new Proxy(frontier, {
    ownKeys() {
      throw new TypeError('ownKeys-boom');
    },
  });
  assert.throws(
    () => validateReflexMRSFrontierV1(throwingOwnKeys),
    /Invalid Reflex MRS frontier schema\. frontier must be an object\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: revokedArr.proxy,
      }),
    /Reflex frontier entries are required\. entries must be an array\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [revokedObj.proxy],
      }),
    /Invalid Reflex frontier entry\. entries\[0\] must be an object with selectedAtomIds\./
  );
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [
          { ...frontier.entries[0], selectedAtomIds: revokedArr.proxy },
        ],
      }),
    /Invalid Reflex frontier entry\. entries\[0\]\.selectedAtomIds must be an array\./
  );
  const negZeroSelected = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      validateReflexMRSFrontierV1({
        ...frontier,
        entries: [{ ...frontier.entries[0], selectedAtomIds: negZeroSelected }],
      }),
    /Invalid Reflex frontier entry\. entries\[0\]\.selectedAtomIds must be an array\./
  );
  assert.throws(
    () => lookupReflexMRSFrontierV1(frontier, revokedArr.proxy),
    /Reflex frontier lookup candidates must be unique\. candidateAtomIds must be an array\./
  );
  assert.throws(
    () => lookupReflexMRSFrontierV1(frontier, ['a1'], revokedObj.proxy),
    /Reflex frontier lookup options must be an object\./
  );
});
