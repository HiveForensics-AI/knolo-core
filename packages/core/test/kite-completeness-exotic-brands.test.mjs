import assert from 'node:assert/strict';
import test from 'node:test';
import {
  completenessGapIds,
  coveredObligationIds,
  negativeCollections,
} from '../dist/kite/completeness.js';
import { KiteError } from '../dist/kite/errors.js';

test('completeness helpers reject exotic built-ins for rules, container, and declarations', () => {
  const validRule = { id: 'c1', collection: 'invoices', obligationId: 'ob-1' };
  const validDecl = { id: 'c1', collection: 'invoices', signed: true };
  const validCompleteness = { declarations: [validDecl] };

  const exoticRule = Object.assign(new Date(), validRule);
  assert.throws(
    () => negativeCollections([exoticRule]),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  const reparentedCompleteness = Object.assign(new Map(), validCompleteness);
  Object.setPrototypeOf(reparentedCompleteness, Object.prototype);
  assert.throws(
    () => completenessGapIds([validRule], reparentedCompleteness),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  const exoticDecl = Object.assign(new RegExp('a'), validDecl);
  assert.throws(
    () => coveredObligationIds([validRule], { declarations: [exoticDecl] }, new Set(['ob-1'])),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
});
