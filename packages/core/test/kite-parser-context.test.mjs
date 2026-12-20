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

test('parsers memoize validated fields so mutating getters cannot alter returned values', () => {
  let changeObReads = 0;
  const parsedChanges = parseKiteChanges(
    {
      format: 'knolo-kite-changes-1',
      changes: [
        {
          id: 'one',
          kind: 'retract',
          get obligationId() {
            changeObReads += 1;
            return changeObReads === 1 ? 'a' : 'other';
          },
        },
      ],
    },
    contract
  );
  assert.deepEqual(parsedChanges.changes, [
    { id: 'one', kind: 'retract', obligationId: 'a' },
  ]);
  assert.equal(changeObReads, 1);

  let compObReads = 0;
  let conflictRightReads = 0;
  const twoObligationContract = {
    ...contract,
    obligations: [
      { id: 'a', kind: 'evidence', term: 't1' },
      { id: 'b', kind: 'evidence', term: 't2' },
    ],
  };
  const parsedRules = parseKiteRules(
    {
      ...rules,
      conflicts: [
        {
          left: 'a',
          get right() {
            conflictRightReads += 1;
            return conflictRightReads === 1 ? 'b' : 'tampered';
          },
        },
      ],
      completeness: [
        {
          id: 'r1',
          collection: 'c1',
          get obligationId() {
            compObReads += 1;
            return compObReads === 1 ? 'a' : 'tampered';
          },
        },
      ],
    },
    twoObligationContract
  );
  assert.deepEqual(parsedRules.conflicts, [{ left: 'a', right: 'b' }]);
  assert.deepEqual(parsedRules.completeness, [
    { id: 'r1', collection: 'c1', obligationId: 'a' },
  ]);
  assert.equal(conflictRightReads, 1);
  assert.equal(compObReads, 1);

  let declIdReads = 0;
  const parsedComp = parseKiteCompleteness(
    {
      format: 'knolo-kite-completeness-1',
      declarations: [
        {
          get id() {
            declIdReads += 1;
            return declIdReads === 1 ? 'r1' : 'tampered';
          },
          collection: 'c1',
          signed: true,
        },
      ],
    },
    parsedRules
  );
  assert.deepEqual(parsedComp.declarations, [
    { id: 'r1', collection: 'c1', signed: true },
  ]);
  assert.equal(declIdReads, 1);
});

test('parsers convert null context elements, throwing getters, and revoked Proxies into KITE_RULES_INVALID', () => {
  assert.throws(
    () => parseKiteRules(rules, { obligations: [null] }),
    rulesError(
      'contract.obligations element must be an object with a string id.',
      'contract.obligations.0'
    )
  );
  assert.throws(
    () => parseKiteChanges(changes, { obligations: [null] }),
    rulesError(
      'contract.obligations element must be an object with a string id.',
      'contract.obligations.0'
    )
  );
  assert.throws(
    () =>
      parseKiteCompleteness(
        { format: 'knolo-kite-completeness-1', declarations: [] },
        { completeness: [null] }
      ),
    rulesError(
      'rules.completeness element must be an object with string id and collection.',
      'rules.completeness.0'
    )
  );
  assert.throws(
    () =>
      parseKiteRules(rules, {
        get obligations() {
          throw new Error('boom');
        },
      }),
    rulesError('contract.obligations must be an array.', 'contract.obligations')
  );
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.throws(
    () => parseKiteRules(rules, revoked.proxy),
    rulesError('contract must be an object.', 'contract')
  );
  const revokedList = Proxy.revocable([], {});
  revokedList.revoke();
  assert.throws(
    () => parseKiteChanges(changes, { obligations: revokedList.proxy }),
    rulesError('contract.obligations must be an array.', 'contract.obligations')
  );
});

test('parseKiteCompleteness short-circuits signed when collection mismatches', () => {
  let signedReads = 0;
  const declaration = {
    id: 'c1',
    collection: 'wrong-collection',
    get signed() {
      signedReads += 1;
      throw new Error('signed should not be read when collection mismatches');
    },
  };
  assert.throws(
    () =>
      parseKiteCompleteness(
        {
          format: 'knolo-kite-completeness-1',
          declarations: [declaration],
        },
        { completeness: [{ id: 'c1', collection: 'docs', obligationId: 'a' }] }
      ),
    rulesError(
      'A declaration must repeat the rule collection and be signed.',
      'completeness.declarations.0'
    )
  );
  assert.equal(signedReads, 0);
});

test('rules parsers safely handle getters throwing a revoked Proxy, Symbol length, and mid-loop length truncation', () => {
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  assert.throws(
    () =>
      parseKiteRules(
        {
          format: 'knolo-kite-rules-1',
          proposition: 'Claim.',
          support: ['a'],
          oppose: [],
          require: [],
          completeness: [],
          conflicts: [],
        },
        {
          obligations: [
            {
              get id() {
                throw rev.proxy;
              },
            },
          ],
        }
      ),
    rulesError(
      'contract.obligations element must be an object with a string id.',
      'contract.obligations.0'
    )
  );

  // Proxy returning Symbol length must convert to KiteError instead of TypeError.
  const symbolLengthArray = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return Symbol('len');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      parseKiteRules(
        {
          format: 'knolo-kite-rules-1',
          proposition: 'Claim.',
          support: ['a'],
          oppose: [],
          require: [],
          completeness: [],
          conflicts: [],
        },
        { obligations: symbolLengthArray }
      ),
    rulesError('contract.obligations must be an array.', 'contract.obligations')
  );

  // Proxy returning negative zero length must be rejected like any negative length.
  const negZeroLengthArray = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      parseKiteRules(
        {
          format: 'knolo-kite-rules-1',
          proposition: 'Claim.',
          support: ['a'],
          oppose: [],
          require: [],
          completeness: [],
          conflicts: [],
        },
        { obligations: negZeroLengthArray }
      ),
    rulesError('contract.obligations must be an array.', 'contract.obligations')
  );

  // Mid-loop length truncation in tokenList must be rejected instead of silently truncating.
  const shrinkingSupport = ['a', 'b'];
  Object.defineProperty(shrinkingSupport, 0, {
    enumerable: true,
    configurable: true,
    get() {
      shrinkingSupport.length = 1;
      return 'a';
    },
  });
  assert.throws(
    () =>
      parseKiteRules(
        {
          format: 'knolo-kite-rules-1',
          proposition: 'Claim.',
          support: shrinkingSupport,
          oppose: [],
          require: [],
          completeness: [],
          conflicts: [],
        },
        { obligations: [{ id: 'a' }, { id: 'b' }] }
      ),
    rulesError('Tokens must be short and unique.', 'rules.support')
  );
});

test('parseKiteRules memoizes aliased arrays (support/oppose) and repeated contract obligations within one call', () => {
  let sharedReads = 0;
  const shared = [];
  shared.length = 1;
  Object.defineProperty(shared, 0, {
    enumerable: true,
    configurable: true,
    get() {
      sharedReads += 1;
      return sharedReads === 1 ? 'a' : 'b';
    },
  });

  const parsed = parseKiteRules(
    {
      format: 'knolo-kite-rules-1',
      proposition: 'shared list memoization',
      support: shared,
      oppose: shared,
      require: [],
      conflicts: [],
      completeness: [],
    },
    { obligations: [{ id: 'a' }, { id: 'b' }] }
  );
  assert.equal(sharedReads, 1);
  assert.deepEqual(parsed.support, ['a']);
  assert.deepEqual(parsed.oppose, ['a']);
  assert.notEqual(parsed.support, parsed.oppose);

  // Repeating the same obligation object in contract.obligations reads its id once,
  // so it cannot mint a second known id 'b' on re-read.
  let obIdReads = 0;
  const mutatingObligation = {
    get id() {
      obIdReads += 1;
      return obIdReads === 1 ? 'a' : 'b';
    },
  };
  assert.throws(
    () =>
      parseKiteRules(
        {
          format: 'knolo-kite-rules-1',
          proposition: 'repeated obligation',
          support: ['a'],
          oppose: ['b'],
          require: [],
          conflicts: [],
          completeness: [],
        },
        { obligations: [mutatingObligation, mutatingObligation] }
      ),
    rulesError(
      'A rule id must name an obligation in the contract.',
      'rules.oppose'
    )
  );
  assert.equal(obIdReads, 1);
});

test('parseKiteCompleteness memoizes repeated context rules so one reference cannot yield two rule ids', () => {
  let ruleIdReads = 0;
  let ruleColReads = 0;
  const repeatedRule = {
    get id() {
      ruleIdReads += 1;
      return ruleIdReads === 1 ? 'r1' : 'r2';
    },
    get collection() {
      ruleColReads += 1;
      return 'approvals';
    },
  };
  assert.throws(
    () =>
      parseKiteCompleteness(
        {
          format: 'knolo-kite-completeness-1',
          declarations: [{ id: 'r2', collection: 'approvals', signed: true }],
        },
        { completeness: [repeatedRule, repeatedRule] }
      ),
    rulesError(
      'rules.completeness element must be an object with string id and collection.',
      'rules.completeness.1'
    )
  );
  assert.equal(ruleIdReads, 1);
  assert.equal(ruleColReads, 1);
});

test('parseKiteCompleteness memoizes repeated declaration objects so one declaration cannot produce two IDs', () => {
  let idReads = 0;
  const repeatedDecl = {
    get id() {
      idReads += 1;
      return idReads === 1 ? 'r1' : 'r2';
    },
    collection: 'approvals',
    signed: true,
  };
  assert.throws(
    () =>
      parseKiteCompleteness(
        {
          format: 'knolo-kite-completeness-1',
          declarations: [repeatedDecl, repeatedDecl],
        },
        {
          completeness: [
            { id: 'r1', collection: 'approvals' },
            { id: 'r2', collection: 'approvals' },
          ],
        }
      ),
    rulesError(
      'A declaration must name one completeness rule once.',
      'completeness.declarations.1.id'
    )
  );
  assert.equal(idReads, 1);
});
