import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError, invarianceRoot } from '../dist/kite/index.js';
import { invarianceValue } from '../dist/kite/invariance.js';

function makeWorld() {
  return {
    format: 'knolo-kite-world-1',
    question: 'Is payment approved?',
    asOf: '2026-01-15',
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    obligations: [
      {
        id: 'ob-1',
        kind: 'evidence',
        met: true,
        hitIds: ['hit-1'],
        sources: ['b.txt', 'a.txt'],
      },
    ],
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'payment approved',
      support: ['ob-1'],
      oppose: [],
      require: ['ob-1'],
      conflicts: [],
      completeness: [],
    },
    completeness: {
      format: 'knolo-kite-completeness-1',
      declarations: [],
    },
    changes: [],
    bounds: {
      maxCounterfactualChanges: 2,
      maxGraphNodes: 5000,
      maxRetrievals: 64,
      maxVariants: 2048,
    },
  };
}

test('invarianceValue and invarianceRoot reject non-objects, inherited world fields, sparse arrays, and invalid bounds', () => {
  const valid = makeWorld();
  const baseline = invarianceRoot(valid);
  assert.match(baseline, /^sha256-[0-9a-f]{64}$/);

  for (const bad of [null, undefined, [], 'world', 42]) {
    assert.throws(
      () => invarianceRoot(bad),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
  }

  // Prototype-inherited world / bounds fields must be rejected
  assert.throws(
    () => invarianceRoot(Object.create(valid)),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
  assert.throws(
    () => invarianceRoot({ ...valid, bounds: Object.create(valid.bounds) }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // Invalid bounds (-0, negative, NaN, float) must fail closed with KiteError
  for (const badBound of [-0, -1, Number.NaN, 1.5, Infinity]) {
    assert.throws(
      () =>
        invarianceValue({
          ...valid,
          bounds: { ...valid.bounds, maxVariants: badBound },
        }),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
  }

  // Sparse arrays in obligations / sources / support must fail closed with KiteError
  // eslint-disable-next-line no-sparse-arrays
  const sparseSources = ['a.txt', , 'b.txt'];
  assert.throws(
    () =>
      invarianceRoot({
        ...valid,
        obligations: [{ ...valid.obligations[0], sources: sparseSources }],
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparseSupport = ['ob-1', , 'ob-2'];
  assert.throws(
    () =>
      invarianceRoot({
        ...valid,
        rules: { ...valid.rules, support: sparseSupport },
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
});
