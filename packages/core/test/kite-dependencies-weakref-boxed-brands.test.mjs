import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { dependenciesFromDerivation } from '../dist/kite/dependencies.js';
import { KiteError } from '../dist/kite/index.js';

function reparentDerivation(obj, proto) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, {
    obligationIds: ['ob-1'],
    sourcePartitions: ['src-1'],
    negativeCollections: [],
  });
  return obj;
}

test('dependenciesFromDerivation rejects prototype-stripped WeakRef, FinalizationRegistry, and boxed Symbol/BigInt', () => {
  const candidates = [
    reparentDerivation(new WeakRef({}), Object.prototype),
    reparentDerivation(new WeakRef({}), null),
    reparentDerivation(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    reparentDerivation(new FinalizationRegistry(() => {}), Object.prototype),
    reparentDerivation(new FinalizationRegistry(() => {}), null),
    reparentDerivation(
      vm.runInNewContext('new FinalizationRegistry(() => {})'),
      Object.prototype
    ),
    reparentDerivation(Object(Symbol('dep')), Object.prototype),
    reparentDerivation(Object(Symbol('dep')), null),
    reparentDerivation(Object(3n), Object.prototype),
    reparentDerivation(Object(3n), null),
  ];
  for (const derivation of candidates) {
    assert.throws(
      () => dependenciesFromDerivation(derivation),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
  }
});
