import assert from 'node:assert/strict';
import test from 'node:test';
import {
  completenessGapIds,
  coveredObligationIds,
  negativeCollections,
} from '../dist/kite/completeness.js';
import { KiteError } from '../dist/kite/errors.js';

test('completeness helpers reject rules that bind the same rule id to conflicting collections', () => {
  const conflictingRules = [
    { id: 'reg', collection: 'approvals', obligationId: 'ob-1' },
    { id: 'reg', collection: 'waivers', obligationId: 'ob-2' },
  ];
  const completeness = {
    format: 'knolo-kite-completeness-1',
    declarations: [{ id: 'reg', collection: 'approvals', signed: true }],
  };

  assert.throws(
    () =>
      coveredObligationIds(
        conflictingRules,
        completeness,
        new Set(['ob-1', 'ob-2'])
      ),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_RULES_INVALID' &&
      err.path === 'rules.completeness.1.collection'
  );

  assert.throws(
    () => completenessGapIds(conflictingRules, completeness),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_RULES_INVALID' &&
      err.path === 'rules.completeness.1.collection'
  );

  assert.throws(
    () => negativeCollections(conflictingRules),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_RULES_INVALID' &&
      err.path === 'rules.completeness.1.collection'
  );
});

test('completeness helpers still allow a shared rule id with the same collection across distinct obligations', () => {
  const sharedSameCollection = [
    { id: 'reg', collection: 'approvals', obligationId: 'ob-1' },
    { id: 'reg', collection: 'approvals', obligationId: 'ob-2' },
  ];
  const completeness = {
    format: 'knolo-kite-completeness-1',
    declarations: [{ id: 'reg', collection: 'approvals', signed: true }],
  };

  assert.deepEqual(
    coveredObligationIds(
      sharedSameCollection,
      completeness,
      new Set(['ob-1', 'ob-2'])
    ),
    ['ob-1', 'ob-2']
  );
  assert.deepEqual(completenessGapIds(sharedSameCollection, completeness), []);
  assert.deepEqual(negativeCollections(sharedSameCollection), ['approvals']);
});
