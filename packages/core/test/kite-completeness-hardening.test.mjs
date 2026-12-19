import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/errors.js';
import {
  completenessGapIds,
  coveredObligationIds,
  negativeCollections,
  openRequirementIds,
} from '../dist/kite/completeness.js';

const validRules = [{ id: 'r1', collection: 'col-a', obligationId: 'ob-1' }];
const validCompleteness = {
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
    coveredObligationIds(sparse, validCompleteness, new Set(['ob-1']))
  );
  const elapsedMs = performance.now() - start;
  assert.ok(elapsedMs < 200, `Expected O(1) rejection, took ${elapsedMs}ms`);

  assertKiteRulesInvalid(() =>
    openRequirementIds(new Array(1e8), new Set(), new Set())
  );
  assertKiteRulesInvalid(() =>
    completenessGapIds(validRules, { declarations: new Array(1e8) })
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
  const { proxy: revoked, revoke } = Proxy.revocable(validCompleteness, {});
  revoke();
  assertKiteRulesInvalid(() =>
    coveredObligationIds(validRules, revoked, new Set(['ob-1']))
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
    coveredObligationIds(validRules, validCompleteness, throwingLookup)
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
  assertKiteRulesInvalid(() => completenessGapIds(validRules, new Date()));
  assertKiteRulesInvalid(() => negativeCollections([new Map()]));
  class CustomRule {}
  const classRule = Object.assign(new CustomRule(), validRules[0]);
  assertKiteRulesInvalid(() => negativeCollections([classRule]));

  const nullProtoCompleteness = Object.assign(
    Object.create(null),
    validCompleteness
  );
  assert.deepEqual(
    coveredObligationIds(validRules, nullProtoCompleteness, new Set(['ob-1'])),
    ['ob-1']
  );
  assert.deepEqual(
    openRequirementIds(['ob-1', 'ob-2'], new Set(['ob-1']), new Set()),
    ['ob-2']
  );
  assert.deepEqual(completenessGapIds(validRules, nullProtoCompleteness), []);
  assert.deepEqual(negativeCollections(validRules), ['col-a']);
});
