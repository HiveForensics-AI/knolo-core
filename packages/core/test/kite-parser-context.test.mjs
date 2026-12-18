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
  question: 'q',
  obligations: [{ id: 'a', kind: 'evidence', term: 'alpha' }],
};
const rules = {
  format: 'knolo-kite-rules-1',
  proposition: 'p',
  support: ['a'],
  oppose: [],
  require: [],
  conflicts: [],
  completeness: [],
};

function rulesError(message, path) {
  return (error) =>
    error instanceof KiteError &&
    error.code === 'KITE_RULES_INVALID' &&
    error.message === message &&
    error.path === path;
}

test('parseKiteRules and parseKiteChanges report a contract they cannot read', () => {
  for (const value of [null, undefined, [], 'x']) {
    assert.throws(
      () => parseKiteRules(rules, value),
      rulesError('contract must be an object.', 'contract'),
      String(value)
    );
    assert.throws(
      () => parseKiteChanges(undefined, value),
      rulesError('contract must be an object.', 'contract'),
      String(value)
    );
  }
  for (const value of [{}, { obligations: 'a' }]) {
    assert.throws(
      () => parseKiteRules(rules, value),
      rulesError(
        'contract.obligations must be an array.',
        'contract.obligations'
      )
    );
    assert.throws(
      () =>
        parseKiteChanges(
          { format: 'knolo-kite-changes-1', changes: [] },
          value
        ),
      rulesError(
        'contract.obligations must be an array.',
        'contract.obligations'
      )
    );
  }
});

test('parseKiteCompleteness reports rules it cannot read', () => {
  for (const value of [null, undefined, []]) {
    assert.throws(
      () => parseKiteCompleteness(undefined, value),
      rulesError('rules must be an object.', 'rules'),
      String(value)
    );
  }
  assert.throws(
    () =>
      parseKiteCompleteness(
        { format: 'knolo-kite-completeness-1', declarations: [] },
        { completeness: 'x' }
      ),
    rulesError('rules.completeness must be an array.', 'rules.completeness')
  );
});

test('readable contexts keep the parsed results and the input errors', () => {
  assert.deepEqual(parseKiteRules(rules, contract).support, ['a']);
  assert.deepEqual(parseKiteChanges(undefined, contract), {
    format: 'knolo-kite-changes-1',
    changes: [],
  });
  assert.deepEqual(
    parseKiteCompleteness(undefined, parseKiteRules(rules, contract)),
    {
      format: 'knolo-kite-completeness-1',
      declarations: [],
    }
  );
  assert.throws(
    () => parseKiteRules(null, contract),
    rulesError('Expected an object.', 'rules')
  );
  assert.throws(
    () => parseKiteChanges(null, contract),
    rulesError('Expected an object.', 'changes')
  );
  assert.throws(
    () => parseKiteCompleteness(null, rules),
    rulesError('Expected an object.', 'completeness')
  );
});
