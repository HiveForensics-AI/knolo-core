import assert from 'node:assert/strict';
import test from 'node:test';
import { combinations } from '../dist/kite/counterfactual.js';
import { KiteError, deriveKiteWorld } from '../dist/kite/index.js';

function makeChanges(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `c${i}`,
    kind: 'add_record',
    obligationId: 'approval',
  }));
}

function makeWorld(overrides = {}) {
  return {
    format: 'kite-world-1',
    question: 'Is deployment approved?',
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    asOf: null,
    obligations: [
      {
        id: 'approval',
        kind: 'record',
        met: false,
        sources: ['s1'],
        hitIds: [],
      },
      {
        id: 'policy',
        kind: 'record',
        met: true,
        sources: ['s1'],
        hitIds: ['h1'],
      },
    ],
    rules: {
      format: 'kite-rules-1',
      proposition: 'deployment-approved',
      support: ['policy'],
      oppose: [],
      require: ['approval'],
      conflicts: [],
      completeness: [
        {
          id: 'decl-approvals',
          collection: 'approvals',
          obligationId: 'approval',
        },
      ],
    },
    completeness: {
      declarations: [
        {
          id: 'decl-approvals',
          collection: 'approvals',
          signed: true,
        },
      ],
    },
    changes: [],
    bounds: {
      maxGraphNodes: 5000,
      maxVariants: 2048,
      maxCounterfactualChanges: 0,
      maxRetrievals: 64,
    },
    ...overrides,
  };
}

test('combinations(items, 0) accepts >2048 dense items while still rejecting sparse/hostile arrays', () => {
  const dense = Array.from({ length: 2500 }, (_, i) => i);
  assert.deepEqual(combinations(dense, 0), [[]]);

  // size >= 1 still enforces MAX_COMBINATION_ITEMS (2048)
  assert.throws(
    () => combinations(dense, 1),
    (err) => err instanceof KiteError && err.code === 'BOUND_EXCEEDED'
  );

  // Sparse array with size === 0 still fails contract validation
  const sparse = ['a'];
  sparse.length = 3000;
  assert.throws(
    () => combinations(sparse, 0),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );

  // Hostile length-throwing Proxy with size === 0 still fails contract validation
  const proxyItems = new Proxy([], {
    get(target, prop) {
      if (prop === 'length') throw new Error('length-trap');
      return Reflect.get(target, prop);
    },
  });
  assert.throws(
    () => combinations(proxyItems, 0),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});

test('deriveKiteWorld with maxCounterfactualChanges === 0 evaluates base world even with >2048 changes', () => {
  const world = makeWorld({
    changes: makeChanges(2500),
    bounds: {
      maxGraphNodes: 5000,
      maxVariants: 2048,
      maxCounterfactualChanges: 0,
      maxRetrievals: 64,
    },
  });
  const result = deriveKiteWorld(world);
  assert.equal(result.verdict, 'REFUTED_IN_SCOPE');
  assert.equal(result.baseWorld, 'REFUTED');
  assert.equal(result.agrees, true);
  assert.equal(result.witness, null);
  assert.equal(result.worldsChecked, 1);
  assert.equal(result.variantsChecked, 1);
  assert.equal(result.worlds.length, 1);
  assert.deepEqual(result.worlds[0], { changeIds: [], label: 'REFUTED' });
  assert.equal(typeof result.invarianceRoot, 'string');
});

test('deriveKiteWorld catches BOUND_EXCEEDED from combinations() when maxVariants > 2048 and changes.length > 2048', () => {
  const world = makeWorld({
    changes: makeChanges(2500),
    bounds: {
      maxGraphNodes: 5000,
      maxVariants: 5000,
      maxCounterfactualChanges: 1,
      maxRetrievals: 64,
    },
  });
  const result = deriveKiteWorld(world);
  assert.equal(result.verdict, 'BOUND_EXCEEDED');
  assert.equal(result.baseWorld, null);
  assert.equal(result.agrees, false);
  assert.equal(result.witness, null);
  assert.equal(result.worldsChecked, 0);
  assert.deepEqual(result.worlds, []);
  assert.equal(result.invarianceRoot, null);
  assert.equal(result.variantsChecked, 0);
  assert.equal(result.counterfactualChanges, 0);
});

test('deriveKiteWorld still returns BOUND_EXCEEDED when maxVariants is 0 and rethrows contract errors from combinations()', () => {
  const zeroBudget = deriveKiteWorld(
    makeWorld({
      changes: makeChanges(5),
      bounds: {
        maxGraphNodes: 5000,
        maxVariants: 0,
        maxCounterfactualChanges: 0,
        maxRetrievals: 64,
      },
    })
  );
  assert.equal(zeroBudget.verdict, 'BOUND_EXCEEDED');
  assert.equal(zeroBudget.worldsChecked, 0);
  assert.equal(zeroBudget.invarianceRoot, null);

  const sparseChanges = [
    { id: 'c0', kind: 'add_record', obligationId: 'approval' },
  ];
  sparseChanges.length = 3;
  assert.throws(
    () =>
      deriveKiteWorld(
        makeWorld({
          changes: sparseChanges,
          bounds: {
            maxGraphNodes: 5000,
            maxVariants: 100,
            maxCounterfactualChanges: 1,
            maxRetrievals: 64,
          },
        })
      ),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});
