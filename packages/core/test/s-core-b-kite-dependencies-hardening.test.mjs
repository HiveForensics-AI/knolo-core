import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/errors.js';
import { dependenciesFromDerivation } from '../dist/kite/dependencies.js';

test('dependenciesFromDerivation fails closed with KiteError on throwing getters, huge sparse arrays, -0 Proxy length, and NUL/lone surrogates', () => {
  const valid = {
    obligationIds: ['ob1'],
    sourcePartitions: ['p1'],
    negativeCollections: ['c1'],
  };
  assert.deepEqual(dependenciesFromDerivation(valid), valid);

  // Throwing getter on field or element fails closed as KiteError
  const throwingDeriv = { ...valid };
  Object.defineProperty(throwingDeriv, 'obligationIds', {
    enumerable: true,
    get() {
      throw new Error('getter boom');
    },
  });
  assert.throws(
    () => dependenciesFromDerivation(throwingDeriv),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  const throwingElem = ['ok'];
  Object.defineProperty(throwingElem, 0, {
    enumerable: true,
    get() {
      throw new Error('elem boom');
    },
  });
  assert.throws(
    () => dependenciesFromDerivation({ ...valid, obligationIds: throwingElem }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // Huge sparse array rejected instantaneously
  assert.throws(
    () => dependenciesFromDerivation({ ...valid, obligationIds: new Array(10_000_000) }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // -0 Proxy length rejected
  const negZeroArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => dependenciesFromDerivation({ ...valid, sourcePartitions: negZeroArr }),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // NUL bytes and lone UTF-16 surrogates rejected
  for (const bad of ['bad\u0000id', 'bad\ud800id', 'bad\udc00id']) {
    assert.throws(
      () => dependenciesFromDerivation({ ...valid, obligationIds: [bad] }),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
    assert.throws(
      () => dependenciesFromDerivation({ ...valid, sourcePartitions: [bad] }),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
    assert.throws(
      () => dependenciesFromDerivation({ ...valid, negativeCollections: [bad] }),
      (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
    );
  }
});
