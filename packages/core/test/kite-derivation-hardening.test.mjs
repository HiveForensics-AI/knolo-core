import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KiteError,
  deriveKiteWorld,
  invarianceRoot,
  labelKiteWorld,
} from '../dist/kite/index.js';

function makeWorld(overrides = {}) {
  return {
    format: 'knolo-kite-world-1',
    question: 'Is deployment approved?',
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    asOf: null,
    obligations: [
      { id: 'approval', kind: 'authority', met: true, sources: ['s1'], hitIds: ['h1'] },
      { id: 'policy', kind: 'evidence', met: true, sources: ['s2'], hitIds: ['h2'] },
    ],
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'deployment-approved',
      support: ['policy'],
      oppose: [],
      require: ['approval'],
      conflicts: [],
      completeness: [
        { id: 'decl-approvals', collection: 'approvals', obligationId: 'approval' },
      ],
    },
    completeness: {
      format: 'knolo-kite-completeness-1',
      declarations: [
        { id: 'decl-approvals', collection: 'approvals', signed: true },
      ],
    },
    changes: [],
    bounds: {
      maxGraphNodes: 5000,
      maxVariants: 2048,
      maxCounterfactualChanges: 2,
      maxRetrievals: 64,
    },
    ...overrides,
  };
}

test('deriveKiteWorld snapshots world once so getter TOCTOU cannot split verdict from invarianceRoot or bypass bounds', () => {
  const staticWorld = makeWorld();
  const expectedRoot = invarianceRoot(staticWorld);

  let obligationReads = 0;
  let changeReads = 0;
  let declarationReads = 0;
  let maxCounterfactualReads = 0;

  const world = makeWorld();
  Object.defineProperty(world, 'obligations', {
    enumerable: true,
    configurable: true,
    get() {
      obligationReads += 1;
      if (obligationReads === 1) return staticWorld.obligations;
      return [
        { id: 'approval', kind: 'authority', met: false, sources: ['evil'], hitIds: [] },
        { id: 'policy', kind: 'evidence', met: false, sources: ['evil'], hitIds: [] },
      ];
    },
  });
  Object.defineProperty(world, 'changes', {
    enumerable: true,
    configurable: true,
    get() {
      changeReads += 1;
      if (changeReads === 1) return [];
      return Array.from({ length: 100 }, (_, i) => ({
        id: `c${i}`,
        kind: 'retract',
        obligationId: 'policy',
      }));
    },
  });
  Object.defineProperty(world.completeness, 'declarations', {
    enumerable: true,
    configurable: true,
    get() {
      declarationReads += 1;
      if (declarationReads === 1) return staticWorld.completeness.declarations;
      return [{ id: 'decl-approvals', collection: 'approvals', signed: false }];
    },
  });
  Object.defineProperty(world.bounds, 'maxCounterfactualChanges', {
    enumerable: true,
    configurable: true,
    get() {
      maxCounterfactualReads += 1;
      if (maxCounterfactualReads === 1) return 2;
      return 0;
    },
  });

  const derived = deriveKiteWorld(world);
  assert.equal(obligationReads, 1);
  assert.equal(changeReads, 1);
  assert.equal(declarationReads, 1);
  assert.equal(maxCounterfactualReads, 1);
  assert.equal(derived.verdict, 'WARRANTED_IN_SCOPE');
  assert.equal(derived.invarianceRoot, expectedRoot);
});

test('deriveKiteWorld validates all four own bounds including -0 and before BOUND_EXCEEDED short-circuit', () => {
  const manyChanges = Array.from({ length: 5 }, (_, i) => ({
    id: `c${i}`,
    kind: 'retract',
    obligationId: 'policy',
  }));
  for (const badBounds of [
    { ...makeWorld().bounds, maxVariants: -0 },
    { ...makeWorld().bounds, maxCounterfactualChanges: -0 },
    { ...makeWorld().bounds, maxGraphNodes: -1 },
    { ...makeWorld().bounds, maxGraphNodes: -0 },
    { ...makeWorld().bounds, maxRetrievals: Number.NaN },
    { ...makeWorld().bounds, maxRetrievals: -0 },
    Object.assign(Object.create({ maxVariants: 10 }), {
      maxGraphNodes: 5000,
      maxCounterfactualChanges: 2,
      maxRetrievals: 64,
    }),
  ]) {
    assert.throws(
      () => deriveKiteWorld(makeWorld({ bounds: badBounds, changes: manyChanges })),
      (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
    );
  }
});

test('deriveKiteWorld rejects non-boolean obligation.met, duplicate obligation ids, and sparse arrays', () => {
  assert.throws(
    () =>
      deriveKiteWorld(
        makeWorld({
          obligations: [
            { id: 'policy', kind: 'evidence', met: 'false', sources: ['s1'], hitIds: [] },
          ],
        })
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  assert.throws(
    () =>
      deriveKiteWorld(
        makeWorld({
          obligations: [
            { id: 'policy', kind: 'evidence', met: true, sources: ['s1'], hitIds: ['h1'] },
            { id: 'policy', kind: 'evidence', met: false, sources: ['s2'], hitIds: [] },
          ],
        })
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // Sparse arrays in obligations, rules, completeness declarations, and changes.
  const sparseObligations = new Array(2);
  sparseObligations[0] = makeWorld().obligations[0];
  assert.throws(
    () => deriveKiteWorld(makeWorld({ obligations: sparseObligations })),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  const sparseDecls = new Array(2);
  sparseDecls[0] = { id: 'decl-approvals', collection: 'approvals', signed: true };
  assert.throws(
    () => deriveKiteWorld(makeWorld({ completeness: { declarations: sparseDecls } })),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  const sparseSupport = new Array(2);
  sparseSupport[0] = 'policy';
  assert.throws(
    () =>
      labelKiteWorld(
        new Set(['policy']),
        makeWorld({ rules: { ...makeWorld().rules, support: sparseSupport } })
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );
});

test('signedCompletenessOf rejects malformed/inherited declarations and preserves all collections for shared rule ids', () => {
  const inheritedIdDecl = Object.assign(Object.create({ id: 'decl-approvals' }), {
    collection: 'approvals',
    signed: true,
  });
  assert.throws(
    () =>
      labelKiteWorld(
        new Set(['policy']),
        makeWorld({ completeness: { declarations: [inheritedIdDecl] } })
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  assert.throws(
    () =>
      labelKiteWorld(
        new Set(['policy']),
        makeWorld({ completeness: { declarations: [null] } })
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  // Two completeness rules sharing the same id with different collections must both stay matchable
  // (a second rule with the same id must not overwrite the first rule's collection).
  const multiCollectionWorld = makeWorld({
    obligations: [
      { id: 'approval', kind: 'authority', met: false, sources: ['s1'], hitIds: [] },
      { id: 'policy', kind: 'evidence', met: true, sources: ['s2'], hitIds: ['h2'] },
    ],
    rules: {
      ...makeWorld().rules,
      completeness: [
        { id: 'shared-decl', collection: 'approvals-a', obligationId: 'approval' },
        { id: 'shared-decl', collection: 'approvals-b', obligationId: 'policy' },
      ],
    },
    completeness: {
      declarations: [
        { id: 'shared-decl', collection: 'approvals-a', signed: true },
      ],
    },
  });
  assert.equal(labelKiteWorld(new Set(['policy']), multiCollectionWorld), 'REFUTED');

  // When two completeness rules target the same unmet obligation, signing only one stays UNDERDETERMINED.
  const partialSharedObligationWorld = makeWorld({
    obligations: [
      { id: 'approval', kind: 'authority', met: false, sources: ['s1'], hitIds: [] },
      { id: 'policy', kind: 'evidence', met: true, sources: ['s2'], hitIds: ['h2'] },
    ],
    rules: {
      ...makeWorld().rules,
      completeness: [
        { id: 'shared-decl', collection: 'approvals-a', obligationId: 'approval' },
        { id: 'shared-decl', collection: 'approvals-b', obligationId: 'approval' },
      ],
    },
    completeness: {
      declarations: [
        { id: 'shared-decl', collection: 'approvals-a', signed: true },
      ],
    },
  });
  assert.equal(
    labelKiteWorld(new Set(['policy']), partialSharedObligationWorld),
    'UNDERDETERMINED'
  );
});

test('labelKiteWorld validates met lookup and snapshots it once against mutating has()', () => {
  assert.throws(
    () => labelKiteWorld(null, makeWorld()),
    (err) => err instanceof KiteError && err.code === 'KITE_RULES_INVALID'
  );

  let policyCalls = 0;
  const flippingMet = {
    has(id) {
      if (id === 'policy') {
        policyCalls += 1;
        return policyCalls === 1;
      }
      return id === 'approval';
    },
  };
  assert.equal(labelKiteWorld(flippingMet, makeWorld()), 'SUPPORTED_CLOSED');
  assert.equal(policyCalls, 1);
});

test('deriveKiteWorld clones witness array so mutating witness does not mutate worlds entries', () => {
  const world = makeWorld({
    changes: [{ id: 'c-retract', kind: 'retract', obligationId: 'policy' }],
  });
  const derived = deriveKiteWorld(world);
  assert.deepEqual(derived.witness, ['c-retract']);
  derived.witness.push('tampered');
  const matchingStep = derived.worlds.find((w) => w.label !== derived.baseWorld);
  assert.deepEqual(matchingStep.changeIds, ['c-retract']);
});
