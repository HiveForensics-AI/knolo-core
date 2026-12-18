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
const completeness = {
  format: 'knolo-kite-completeness-1',
  declarations: [],
};
const changes = { format: 'knolo-kite-changes-1', changes: [] };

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
      () => parseKiteChanges(changes, value),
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
      () => parseKiteChanges(changes, value),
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
      () => parseKiteCompleteness(completeness, value),
      rulesError('rules must be an object.', 'rules'),
      String(value)
    );
  }
  assert.throws(
    () => parseKiteCompleteness(completeness, { completeness: 'x' }),
    rulesError('rules.completeness must be an array.', 'rules.completeness')
  );
});

test('the default results and the input errors keep priority over the context', () => {
  for (const value of [null, undefined, [], {}]) {
    assert.deepEqual(
      parseKiteCompleteness(undefined, value),
      { format: 'knolo-kite-completeness-1', declarations: [] },
      String(value)
    );
    assert.deepEqual(
      parseKiteChanges(undefined, value),
      { format: 'knolo-kite-changes-1', changes: [] },
      String(value)
    );
    assert.throws(
      () => parseKiteRules(null, value),
      rulesError('Expected an object.', 'rules'),
      String(value)
    );
    assert.throws(
      () => parseKiteCompleteness(null, value),
      rulesError('Expected an object.', 'completeness'),
      String(value)
    );
    assert.throws(
      () => parseKiteChanges(null, value),
      rulesError('Expected an object.', 'changes'),
      String(value)
    );
  }
  assert.throws(
    () => parseKiteChanges({ format: 'x', changes: [] }, {}),
    rulesError('Changes format is not knolo-kite-changes-1.', 'changes.format')
  );
  assert.throws(
    () =>
      parseKiteCompleteness(
        { format: 'knolo-kite-completeness-1', declarations: 'x' },
        {}
      ),
    rulesError(
      'Completeness declarations must be an array.',
      'completeness.declarations'
    )
  );
});

test('readable contexts keep the parsed results and the input errors', () => {
  assert.deepEqual(parseKiteRules(rules, contract).support, ['a']);
  assert.deepEqual(parseKiteChanges(undefined, contract), {
    format: 'knolo-kite-changes-1',
    changes: [],
  });
  assert.deepEqual(parseKiteChanges(changes, contract), {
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

test('parsers read contract.obligations and rules.completeness only once', () => {
  let rulesReads = 0;
  const oneShotContractForRules = {
    get obligations() {
      rulesReads += 1;
      return rulesReads === 1 ? contract.obligations : null;
    },
  };
  assert.deepEqual(parseKiteRules(rules, oneShotContractForRules).support, [
    'a',
  ]);
  assert.equal(rulesReads, 1);

  let completenessReads = 0;
  const oneShotRules = {
    get completeness() {
      completenessReads += 1;
      return completenessReads === 1 ? rules.completeness : null;
    },
  };
  assert.deepEqual(
    parseKiteCompleteness(
      { format: 'knolo-kite-completeness-1', declarations: [] },
      oneShotRules
    ),
    { format: 'knolo-kite-completeness-1', declarations: [] }
  );
  assert.equal(completenessReads, 1);

  let changesReads = 0;
  const oneShotContractForChanges = {
    get obligations() {
      changesReads += 1;
      return changesReads === 1 ? contract.obligations : null;
    },
  };
  assert.deepEqual(parseKiteChanges(changes, oneShotContractForChanges), {
    format: 'knolo-kite-changes-1',
    changes: [],
  });
  assert.equal(changesReads, 1);
});
