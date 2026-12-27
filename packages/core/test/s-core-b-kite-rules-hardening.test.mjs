import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KiteError,
  parseKiteChanges,
  parseKiteCompleteness,
  parseKiteDelta,
  parseKiteRules,
} from '../dist/kite/index.js';
import { parseSemanticRoot } from '../dist/kite/rules.js';

const D1 = `sha256-${'1'.repeat(64)}`;
const D2 = `sha256-${'2'.repeat(64)}`;

const contract = {
  format: 'knolo-kite-contract-1',
  obligations: [
    { id: 'policy', kind: 'evidence', term: 'policy' },
    { id: 'approval', kind: 'authority', term: 'approval' },
  ],
};

function baseRules() {
  return {
    format: 'knolo-kite-rules-1',
    proposition: 'Approve deployment',
    support: ['policy'],
    oppose: [],
    require: ['approval'],
    conflicts: [],
    completeness: [
      { id: 'c1', collection: 'approvals', obligationId: 'approval' },
    ],
  };
}

test('kite/rules parsers reject prototype-stripped exotic built-ins and throwing getters cleanly as KiteError', () => {
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const exotic of [
    strippedError,
    argsObj,
    new Date(),
    new Map(),
    Promise.resolve(1),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
  ]) {
    const withRules = Object.assign(
      Object.create(Object.getPrototypeOf(exotic)),
      baseRules()
    );
    // Direct exotic input with matching own keys on strippedError / args / Date / Promise
    Object.assign(exotic, baseRules());
    assert.throws(
      () => parseKiteRules(exotic, contract),
      (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
    );
    assert.throws(
      () => parseKiteDelta(exotic),
      (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
    );
    assert.throws(
      () =>
        parseSemanticRoot(
          Object.assign(Object.setPrototypeOf(new Error('g'), null), {
            semanticRoot: D1,
          })
        ),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
    void withRules;
  }

  // Throwing getter in objectKeys fails closed as KiteError.
  const throwingRules = { ...baseRules() };
  Object.defineProperty(throwingRules, 'proposition', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  assert.throws(
    () => parseKiteRules(throwingRules, contract),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
});

test('kite/rules rejects huge sparse arrays, mid-loop array mutation, lone surrogates, and NUL bytes', () => {
  const parsedRules = parseKiteRules(baseRules(), contract);

  assert.throws(
    () =>
      parseKiteRules(
        { ...baseRules(), support: new Array(10_000_000) },
        contract
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () =>
      parseKiteCompleteness(
        {
          format: 'knolo-kite-completeness-1',
          declarations: new Array(10_000_000),
        },
        parsedRules
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () =>
      parseKiteChanges(
        { format: 'knolo-kite-changes-1', changes: new Array(10_000_000) },
        contract
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  // Mid-loop array mutation
  const mutating = ['policy'];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    get() {
      mutating.push('approval');
      return 'policy';
    },
  });
  assert.throws(
    () => parseKiteRules({ ...baseRules(), support: mutating }, contract),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  // Lone surrogates and NUL bytes in proposition and delta retractedSources
  assert.throws(
    () =>
      parseKiteRules(
        { ...baseRules(), proposition: 'bad\ud800prop' },
        contract
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () =>
      parseKiteRules(
        { ...baseRules(), proposition: 'bad\u0000prop' },
        contract
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
  assert.throws(
    () =>
      parseKiteDelta({
        format: 'knolo-kite-delta-1',
        fromStateRoot: D1,
        toStateRoot: D2,
        retractedSources: ['bad\udc00.md'],
        insertedCollections: [],
        changedObligationIds: [],
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_DELTA_INVALID'
  );
});

test('parseSemanticRoot fails closed with KITE_GRAPH_INVALID on revoked Proxy and throwing getPrototypeOf Proxy', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(
    () => parseSemanticRoot(revoked),
    (err) => err?.code === 'KITE_GRAPH_INVALID'
  );

  const throwingProto = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new RangeError('proto-trap-boom');
      },
    }
  );
  assert.throws(
    () => parseSemanticRoot(throwingProto),
    (err) => err?.code === 'KITE_GRAPH_INVALID'
  );
});
