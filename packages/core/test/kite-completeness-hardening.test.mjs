import assert from 'node:assert/strict';
import test from 'node:test';
import {
  completenessGapIds,
  coveredObligationIds,
  negativeCollections,
  openRequirementIds,
} from '../dist/kite/completeness.js';
import { KiteError } from '../dist/kite/errors.js';

test('assertDenseArray snapshots elements once so getter mutation cannot hide open completeness gaps', () => {
  const rules = [
    { id: 'c1', collection: 'invoices', obligationId: 'ob-1' },
    { id: 'c2', collection: 'receipts', obligationId: 'ob-2' },
  ];
  const toctouRules = [rules[0]];
  let secondReads = 0;
  Object.defineProperty(toctouRules, 1, {
    enumerable: true,
    configurable: true,
    get() {
      secondReads += 1;
      return secondReads === 1 ? rules[1] : rules[0];
    },
  });
  const completeness = {
    declarations: [{ id: 'c1', collection: 'invoices', signed: true }],
  };
  assert.deepEqual(completenessGapIds(toctouRules, completeness), ['c2']);
  assert.equal(secondReads, 1);

  const deletingRules = [rules[0], rules[1]];
  let delReads = 0;
  Object.defineProperty(deletingRules, 0, {
    enumerable: true,
    configurable: true,
    get() {
      delReads += 1;
      return rules[0];
    },
  });
  assert.deepEqual(negativeCollections(deletingRules), [
    'invoices',
    'receipts',
  ]);
  assert.equal(delReads, 1);
});

test('assertHasLookup captures has() once and requires strict boolean true', () => {
  let hasGetterReads = 0;
  const flippingLookup = {};
  Object.defineProperty(flippingLookup, 'has', {
    enumerable: true,
    get() {
      hasGetterReads += 1;
      if (hasGetterReads === 1) return (id) => id === 'ob-1';
      return () => false;
    },
  });
  const rules = [{ id: 'c1', collection: 'invoices', obligationId: 'ob-1' }];
  const completeness = {
    declarations: [{ id: 'c1', collection: 'invoices', signed: true }],
  };
  assert.deepEqual(coveredObligationIds(rules, completeness, flippingLookup), [
    'ob-1',
  ]);
  assert.equal(hasGetterReads, 1);

  // Truthy non-boolean return from has() must not count as membership.
  const truthyLookup = { has: () => 'yes' };
  assert.deepEqual(coveredObligationIds(rules, completeness, truthyLookup), []);
  assert.deepEqual(openRequirementIds(['ob-1'], truthyLookup, new Set()), [
    'ob-1',
  ]);
});

test('signedCollectionsById rejects duplicate declaration ids including contradictory signed/unsigned pairs', () => {
  const rules = [{ id: 'c1', collection: 'invoices', obligationId: 'ob-1' }];
  for (const declarations of [
    [
      { id: 'c1', collection: 'invoices', signed: true },
      { id: 'c1', collection: 'invoices', signed: false },
    ],
    [
      { id: 'c1', collection: 'invoices', signed: false },
      { id: 'c1', collection: 'invoices', signed: true },
    ],
    [
      { id: 'c1', collection: 'invoices', signed: true },
      { id: 'c1', collection: 'other', signed: true },
    ],
  ]) {
    assert.throws(
      () => completenessGapIds(rules, { declarations }),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );
    assert.throws(
      () => coveredObligationIds(rules, { declarations }, new Set(['ob-1'])),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );
  }
});

test('coveredObligationIds requires ALL completeness rules for an obligation to be signed', () => {
  const rules = [
    { id: 'c1', collection: 'invoices-us', obligationId: 'ob-1' },
    { id: 'c2', collection: 'invoices-eu', obligationId: 'ob-1' },
  ];
  const unmet = new Set(['ob-1']);

  // Only one of two collections signed -> ob-1 is NOT known absent.
  assert.deepEqual(
    coveredObligationIds(
      rules,
      {
        declarations: [
          { id: 'c1', collection: 'invoices-us', signed: true },
          { id: 'c2', collection: 'invoices-eu', signed: false },
        ],
      },
      unmet
    ),
    []
  );

  // Both collections signed -> ob-1 IS covered.
  assert.deepEqual(
    coveredObligationIds(
      rules,
      {
        declarations: [
          { id: 'c1', collection: 'invoices-us', signed: true },
          { id: 'c2', collection: 'invoices-eu', signed: true },
        ],
      },
      unmet
    ),
    ['ob-1']
  );
});

test('openRequirementIds deduplicates preserving order and completenessGapIds returns sorted ids', () => {
  assert.deepEqual(
    openRequirementIds(
      ['ob-b', 'ob-a', 'ob-b', 'ob-c'],
      new Set(['ob-c']),
      new Set()
    ),
    ['ob-b', 'ob-a']
  );
  const unsortedRules = [
    { id: 'c-z', collection: 'z', obligationId: 'ob-1' },
    { id: 'c-a', collection: 'a', obligationId: 'ob-2' },
    { id: 'c-m', collection: 'm', obligationId: 'ob-3' },
  ];
  assert.deepEqual(completenessGapIds(unsortedRules, { declarations: [] }), [
    'c-a',
    'c-m',
    'c-z',
  ]);
});

const validHardeningRules = [
  { id: 'r1', collection: 'col-a', obligationId: 'ob-1' },
];
const validHardeningCompleteness = {
  declarations: [{ id: 'r1', collection: 'col-a', signed: true }],
};

function assertKiteRulesInvalid(fn) {
  assert.throws(
    fn,
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
}

test('completeness rejects huge sparse arrays in O(1) without O(len) allocation', () => {
  const sparse = new Array(1e8);
  const start = performance.now();
  assertKiteRulesInvalid(() =>
    coveredObligationIds(sparse, validHardeningCompleteness, new Set(['ob-1']))
  );
  const elapsedMs = performance.now() - start;
  assert.ok(elapsedMs < 200, `Expected O(1) rejection, took ${elapsedMs}ms`);

  assertKiteRulesInvalid(() =>
    openRequirementIds(new Array(1e8), new Set(), new Set())
  );
  assertKiteRulesInvalid(() =>
    completenessGapIds(validHardeningRules, { declarations: new Array(1e8) })
  );
  assertKiteRulesInvalid(() => negativeCollections(new Array(1e8)));
});

test('completeness rejects Proxy arrays with fabricated or invalid length values', () => {
  const stringLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 'evil';
      return Reflect.get(target, prop, receiver);
    },
  });
  // On unhardened code, new Array('evil') fabricates ['evil'] and openRequirementIds returns ['evil']!
  assertKiteRulesInvalid(() =>
    openRequirementIds(stringLenProxy, new Set(), new Set())
  );
  assertKiteRulesInvalid(() => negativeCollections(stringLenProxy));

  for (const badLen of [-1, 1.5, 2 ** 32, Number.NaN, Symbol('len')]) {
    const proxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assertKiteRulesInvalid(() =>
      openRequirementIds(proxy, new Set(), new Set())
    );
  }
});

test('completeness rejects Proxy arrays whose length mutates mid-validation (TOCTOU)', () => {
  let reads = 0;
  const mutating = new Proxy(['ob-1'], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        reads += 1;
        return reads === 1 ? 1 : 2;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assertKiteRulesInvalid(() =>
    openRequirementIds(mutating, new Set(), new Set())
  );
});

test('completeness wraps revoked Proxies and hostile throwing getters/lookups in KiteError', () => {
  const { proxy: revoked, revoke } = Proxy.revocable(
    validHardeningCompleteness,
    {}
  );
  revoke();
  assertKiteRulesInvalid(() =>
    coveredObligationIds(validHardeningRules, revoked, new Set(['ob-1']))
  );

  const hostileError = new Error('boom');
  Object.defineProperty(hostileError, 'message', {
    get() {
      throw new Error('message getter threw');
    },
  });
  const throwingLookup = {
    has() {
      throw hostileError;
    },
  };
  assertKiteRulesInvalid(() =>
    coveredObligationIds(
      validHardeningRules,
      validHardeningCompleteness,
      throwingLookup
    )
  );
  assertKiteRulesInvalid(() =>
    openRequirementIds(['ob-1'], throwingLookup, new Set())
  );

  const throwingRule = { id: 'r1', collection: 'col-a' };
  Object.defineProperty(throwingRule, 'obligationId', {
    enumerable: true,
    get() {
      throw hostileError;
    },
  });
  assertKiteRulesInvalid(() => negativeCollections([throwingRule]));
});

test('completeness rejects non-plain objects and preserves valid behavior', () => {
  assertKiteRulesInvalid(() =>
    completenessGapIds(validHardeningRules, new Date())
  );
  assertKiteRulesInvalid(() => negativeCollections([new Map()]));
  class CustomRule {}
  const classRule = Object.assign(new CustomRule(), validHardeningRules[0]);
  assertKiteRulesInvalid(() => negativeCollections([classRule]));

  const nullProtoCompleteness = Object.assign(
    Object.create(null),
    validHardeningCompleteness
  );
  assert.deepEqual(
    coveredObligationIds(
      validHardeningRules,
      nullProtoCompleteness,
      new Set(['ob-1'])
    ),
    ['ob-1']
  );
  assert.deepEqual(
    openRequirementIds(['ob-1', 'ob-2'], new Set(['ob-1']), new Set()),
    ['ob-2']
  );
  assert.deepEqual(
    completenessGapIds(validHardeningRules, nullProtoCompleteness),
    []
  );
  assert.deepEqual(negativeCollections(validHardeningRules), ['col-a']);
});
