import assert from 'node:assert/strict';
import test from 'node:test';
import { dependenciesFromDerivation } from '../dist/kite/dependencies.js';
import { KiteError } from '../dist/kite/errors.js';

const validDerivation = {
  obligationIds: ['ob-1'],
  sourcePartitions: ['doc-a.txt'],
  negativeCollections: ['invoices'],
};

test('dependenciesFromDerivation rejects non-object, inherited fields, sparse arrays, and non-string entries', () => {
  for (const bad of [null, undefined, [], 'bad', 123]) {
    assert.throws(
      () => dependenciesFromDerivation(bad),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
  }

  assert.throws(
    () => dependenciesFromDerivation(Object.create(validDerivation)),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // eslint-disable-next-line no-sparse-arrays
  const sparse = ['ob-1', , 'ob-2'];
  assert.throws(
    () =>
      dependenciesFromDerivation({ ...validDerivation, obligationIds: sparse }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
  assert.throws(
    () =>
      dependenciesFromDerivation({
        ...validDerivation,
        sourcePartitions: [123],
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );
  assert.throws(
    () =>
      dependenciesFromDerivation({
        ...validDerivation,
        negativeCollections: null,
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // Valid derivation returns defensive copies
  const deps = dependenciesFromDerivation(validDerivation);
  assert.deepEqual(deps, validDerivation);
  deps.obligationIds.push('mutated');
  assert.deepEqual(validDerivation.obligationIds, ['ob-1']);
});
