import assert from 'node:assert/strict';
import test from 'node:test';
import {
  completenessGapIds,
  coveredObligationIds,
  negativeCollections,
  openRequirementIds,
} from '../dist/kite/completeness.js';
import { KiteError } from '../dist/kite/errors.js';

test('coveredObligationIds and completenessGapIds require signed=true and matching collection and deduplicate results', () => {
  const rules = [
    { id: 'c1', collection: 'invoices', obligationId: 'ob-1' },
    { id: 'c2', collection: 'invoices', obligationId: 'ob-1' },
    { id: 'c3', collection: 'receipts', obligationId: 'ob-2' },
    { id: 'c4', collection: 'audits', obligationId: 'ob-3' },
  ];
  const completeness = {
    format: 'knolo-kite-completeness-1',
    declarations: [
      { id: 'c1', collection: 'invoices', signed: true },
      { id: 'c2', collection: 'invoices', signed: true },
      // Unsigned declaration must NOT cover ob-2 or close gap c3
      { id: 'c3', collection: 'receipts', signed: false },
      // Mismatched collection must NOT cover ob-3 or close gap c4
      { id: 'c4', collection: 'wrong-collection', signed: true },
    ],
  };

  const unmet = new Set(['ob-1', 'ob-2', 'ob-3']);
  assert.deepEqual(coveredObligationIds(rules, completeness, unmet), ['ob-1']);
  assert.deepEqual(completenessGapIds(rules, completeness), ['c3', 'c4']);

  // Prototype-inherited signed/collection on a declaration must not count
  const inheritedDecl = Object.create({
    id: 'c3',
    collection: 'receipts',
    signed: true,
  });
  inheritedDecl.id = 'c3';
  const withInherited = {
    format: 'knolo-kite-completeness-1',
    declarations: [inheritedDecl],
  };
  assert.deepEqual(coveredObligationIds([rules[2]], withInherited, unmet), []);
  assert.deepEqual(completenessGapIds([rules[2]], withInherited), ['c3']);
});

test('KITE completeness helpers reject sparse arrays and malformed inputs with KiteError', () => {
  const validCompleteness = {
    format: 'knolo-kite-completeness-1',
    declarations: [],
  };
  // eslint-disable-next-line no-sparse-arrays
  const sparseRules = [
    ,
    { id: 'c1', collection: 'invoices', obligationId: 'ob-1' },
  ];
  assert.throws(
    () =>
      coveredObligationIds(sparseRules, validCompleteness, new Set(['ob-1'])),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => completenessGapIds(sparseRules, validCompleteness),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => negativeCollections(sparseRules),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  // eslint-disable-next-line no-sparse-arrays
  const sparseReq = ['ob-1', , 'ob-2'];
  assert.throws(
    () => openRequirementIds(sparseReq, new Set(), new Set()),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
});
