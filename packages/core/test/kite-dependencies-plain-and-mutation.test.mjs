import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/index.js';
import { dependenciesFromDerivation } from '../dist/kite/dependencies.js';

const BASE = {
  obligationIds: ['o1'],
  sourcePartitions: ['p1'],
  negativeCollections: ['c1'],
};

test('dependenciesFromDerivation rejects non-plain built-ins and custom prototypes while keeping null-prototype objects', () => {
  for (const bad of [
    Object.assign(new Date(), BASE),
    Object.assign(new Map(), BASE),
    Object.assign(Object.create({ inherited: true }), BASE),
  ]) {
    assert.throws(
      () => dependenciesFromDerivation(bad),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
  }

  const nullProto = Object.assign(Object.create(null), BASE);
  assert.deepEqual(dependenciesFromDerivation(nullProto), BASE);
});

test('dependenciesFromDerivation rejects mid-loop shrinking or growing array mutation', () => {
  const shrinking = [];
  Object.defineProperty(shrinking, '0', {
    enumerable: true,
    configurable: true,
    get() {
      shrinking.length = 1;
      return 'o1';
    },
  });
  shrinking[1] = 999;
  assert.throws(
    () => dependenciesFromDerivation({ ...BASE, obligationIds: shrinking }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_GRAPH_INVALID' &&
      err.path === 'derivation.obligationIds'
  );

  const growing = [];
  Object.defineProperty(growing, '0', {
    enumerable: true,
    configurable: true,
    get() {
      growing.push('p2');
      return 'p1';
    },
  });
  assert.throws(
    () => dependenciesFromDerivation({ ...BASE, sourcePartitions: growing }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_GRAPH_INVALID' &&
      err.path === 'derivation.sourcePartitions'
  );
});
