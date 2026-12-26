import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KiteError,
  parseKiteChanges,
  parseKiteCompleteness,
  parseKiteRules,
} from '../dist/kite/index.js';

const contract = {
  format: 'knolo-kite-contract-1',
  question: 'Can contractor A access production?',
  obligations: [{ id: 'policy', kind: 'authority', term: 'security policy' }],
};

const baseRules = {
  format: 'knolo-kite-rules-1',
  proposition: 'contractor access',
  support: [],
  oppose: ['policy'],
  require: [],
  conflicts: [],
  completeness: [],
};

test('parseKiteRules, parseKiteCompleteness, and parseKiteChanges reject exotic built-ins', () => {
  const exoticRules = Object.assign(new Date(), baseRules);
  assert.throws(
    () => parseKiteRules(exoticRules, contract),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  const reparentedMap = Object.assign(new Map(), baseRules);
  Object.setPrototypeOf(reparentedMap, Object.prototype);
  assert.throws(
    () => parseKiteRules(reparentedMap, contract),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  const parsedRules = parseKiteRules(baseRules, contract);
  const exoticCompleteness = Object.assign(new Set(), {
    format: 'knolo-kite-completeness-1',
    declarations: [],
  });
  Object.setPrototypeOf(exoticCompleteness, Object.prototype);
  assert.throws(
    () => parseKiteCompleteness(exoticCompleteness, parsedRules),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  const exoticChanges = Object.assign(new RegExp('x'), {
    format: 'knolo-kite-changes-1',
    changes: [],
  });
  assert.throws(
    () => parseKiteChanges(exoticChanges, contract),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
});
