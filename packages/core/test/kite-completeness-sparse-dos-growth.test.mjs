import assert from 'node:assert/strict';
import test from 'node:test';
import {
  completenessGapIds,
  coveredObligationIds,
  negativeCollections,
  openRequirementIds,
} from '../dist/kite/completeness.js';
import { KiteError } from '../dist/kite/errors.js';

const VALID_RULE = { id: 'c1', collection: 'invoices', obligationId: 'ob-1' };
const VALID_COMPLETENESS = {
  format: 'knolo-kite-completeness-1',
  declarations: [{ id: 'c1', collection: 'invoices', signed: true }],
};

test('completeness helpers reject huge sparse arrays immediately without pre-allocation DoS', () => {
  const hugeSparse = new Array(1_000_000_000);

  assert.throws(
    () =>
      coveredObligationIds(hugeSparse, VALID_COMPLETENESS, new Set(['ob-1'])),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => completenessGapIds(hugeSparse, VALID_COMPLETENESS),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => negativeCollections(hugeSparse),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => openRequirementIds(hugeSparse, new Set(), new Set()),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () =>
      completenessGapIds([VALID_RULE], {
        format: 'knolo-kite-completeness-1',
        declarations: hugeSparse,
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
});

test('completeness helpers reject getter-driven array growth and shrinkage to block closed-world bypasses', () => {
  // Growing rules array mid-iteration (pushing an unsigned rule) must fail closed.
  const growingRules = [VALID_RULE];
  Object.defineProperty(growingRules, 0, {
    enumerable: true,
    configurable: true,
    get() {
      growingRules.push({
        id: 'c2',
        collection: 'receipts',
        obligationId: 'ob-1',
      });
      return VALID_RULE;
    },
  });
  assert.throws(
    () =>
      coveredObligationIds(growingRules, VALID_COMPLETENESS, new Set(['ob-1'])),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  // Shrinking declarations array mid-iteration must fail closed.
  const shrinkingDecls = [
    { id: 'c1', collection: 'invoices', signed: true },
    { id: 'c2', collection: 'receipts', signed: false },
  ];
  Object.defineProperty(shrinkingDecls, 0, {
    enumerable: true,
    configurable: true,
    get() {
      shrinkingDecls.length = 1;
      return { id: 'c1', collection: 'invoices', signed: true };
    },
  });
  assert.throws(
    () =>
      completenessGapIds([VALID_RULE], {
        format: 'knolo-kite-completeness-1',
        declarations: shrinkingDecls,
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  // Growing requireIds array mid-iteration must fail closed.
  const growingReq = ['ob-1'];
  Object.defineProperty(growingReq, 0, {
    enumerable: true,
    configurable: true,
    get() {
      growingReq.push('ob-2');
      return 'ob-1';
    },
  });
  assert.throws(
    () => openRequirementIds(growingReq, new Set(), new Set()),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
});

test('assertHasLookup rejects Array lookups and wraps Proxy(Set) / throwing has() errors into KiteError', () => {
  const arrayLookup = Object.assign([], { has: () => true });
  assert.throws(
    () => coveredObligationIds([VALID_RULE], VALID_COMPLETENESS, arrayLookup),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => openRequirementIds(['ob-1'], arrayLookup, new Set()),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () => openRequirementIds(['ob-1'], new Set(), arrayLookup),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  // Proxy around Set causes Set.prototype.has.call(proxy, key) to throw TypeError; must wrap as KiteError.
  const proxiedSet = new Proxy(new Set(['ob-1']), {});
  assert.throws(
    () => coveredObligationIds([VALID_RULE], VALID_COMPLETENESS, proxiedSet),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_RULES_INVALID' &&
      err.path === 'unmet'
  );
  assert.throws(
    () => openRequirementIds(['ob-1'], proxiedSet, new Set()),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_RULES_INVALID' &&
      err.path === 'met'
  );
  assert.throws(
    () => openRequirementIds(['ob-1'], new Set(), proxiedSet),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_RULES_INVALID' &&
      err.path === 'covered'
  );

  // Throwing getter on lookup.has must also wrap into KiteError.
  const throwingGetterLookup = {};
  Object.defineProperty(throwingGetterLookup, 'has', {
    get() {
      throw new Error('hostile has getter');
    },
  });
  assert.throws(
    () =>
      coveredObligationIds(
        [VALID_RULE],
        VALID_COMPLETENESS,
        throwingGetterLookup
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
});

test('completeness helpers require non-empty trimmed strings while allowing shared rule.id across distinct obligations', () => {
  for (const blank of ['', '   ', '\t\n']) {
    for (const badRule of [
      { id: blank, collection: 'invoices', obligationId: 'ob-1' },
      { id: 'c1', collection: blank, obligationId: 'ob-1' },
      { id: 'c1', collection: 'invoices', obligationId: blank },
    ]) {
      assert.throws(
        () => coveredObligationIds([badRule], VALID_COMPLETENESS, new Set()),
        (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
      );
      assert.throws(
        () => completenessGapIds([badRule], VALID_COMPLETENESS),
        (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
      );
      assert.throws(
        () => negativeCollections([badRule]),
        (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
      );
    }

    for (const badDecl of [
      { id: blank, collection: 'invoices', signed: true },
      { id: 'c1', collection: blank, signed: true },
    ]) {
      assert.throws(
        () =>
          completenessGapIds([VALID_RULE], {
            format: 'knolo-kite-completeness-1',
            declarations: [badDecl],
          }),
        (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
      );
    }

    assert.throws(
      () => openRequirementIds([blank], new Set(), new Set()),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );
  }

  // Shared rule.id across distinct obligations remains intentionally allowed.
  const sharedRuleIdRules = [
    { id: 'c-shared', collection: 'invoices', obligationId: 'ob-1' },
    { id: 'c-shared', collection: 'invoices', obligationId: 'ob-2' },
  ];
  const signedShared = {
    format: 'knolo-kite-completeness-1',
    declarations: [{ id: 'c-shared', collection: 'invoices', signed: true }],
  };
  assert.deepEqual(
    coveredObligationIds(
      sharedRuleIdRules,
      signedShared,
      new Set(['ob-1', 'ob-2'])
    ),
    ['ob-1', 'ob-2']
  );
  assert.deepEqual(completenessGapIds(sharedRuleIdRules, signedShared), []);
});
