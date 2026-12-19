import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/index.js';
import { dependenciesFromDerivation } from '../dist/kite/dependencies.js';

const BASE = {
  obligationIds: ['o1'],
  sourcePartitions: ['p1'],
  negativeCollections: ['c1'],
};

test('dependenciesFromDerivation rejects revoked Proxy derivation and array fields with KiteError', () => {
  const revokedRoot = Proxy.revocable({ ...BASE }, {});
  revokedRoot.revoke();
  assert.throws(
    () => dependenciesFromDerivation(revokedRoot.proxy),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_GRAPH_INVALID' &&
      err.path === 'derivation'
  );

  const revokedArr = Proxy.revocable(['o1'], {});
  revokedArr.revoke();
  assert.throws(
    () =>
      dependenciesFromDerivation({ ...BASE, obligationIds: revokedArr.proxy }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_GRAPH_INVALID' &&
      err.path === 'derivation.obligationIds'
  );
});

test('dependenciesFromDerivation reads each record field and array element at most once (no TOCTOU double-read)', () => {
  let fieldReads = 0;
  let elemReads = 0;
  const arr = ['o1'];
  const arrProxy = new Proxy(arr, {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') elemReads += 1;
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
    get(target, prop, receiver) {
      if (prop === '0') elemReads += 1;
      return Reflect.get(target, prop, receiver);
    },
  });
  const derivationProxy = new Proxy(
    { ...BASE, obligationIds: arrProxy },
    {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'obligationIds') fieldReads += 1;
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
      get(target, prop, receiver) {
        if (prop === 'obligationIds') fieldReads += 1;
        return Reflect.get(target, prop, receiver);
      },
    }
  );

  const deps = dependenciesFromDerivation(derivationProxy);
  assert.deepEqual(deps, BASE);
  assert.equal(fieldReads, 1);
  assert.equal(elemReads, 1);
});

test('dependenciesFromDerivation rejects invalid Proxy array lengths (-1, -0, NaN, 1.5, huge) instead of failing open', () => {
  for (const badLen of [
    -1,
    -0,
    Number.NaN,
    1.5,
    Number.POSITIVE_INFINITY,
    2_000_000,
  ]) {
    const forgedArray = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () =>
        dependenciesFromDerivation({ ...BASE, sourcePartitions: forgedArray }),
      (err) =>
        err instanceof KiteError &&
        err.code === 'KITE_GRAPH_INVALID' &&
        err.path === 'derivation.sourcePartitions',
      `expected KiteError for forged length ${String(badLen)}`
    );
  }
});

test('dependenciesFromDerivation wraps throwing getters into KiteError and resists Object.prototype descriptor pollution', () => {
  const throwingField = { ...BASE };
  Object.defineProperty(throwingField, 'negativeCollections', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('secret getter boom');
    },
  });
  assert.throws(
    () => dependenciesFromDerivation(throwingField),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_GRAPH_INVALID' &&
      err.path === 'derivation.negativeCollections'
  );

  const throwingElem = ['o1'];
  Object.defineProperty(throwingElem, '0', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('element getter boom');
    },
  });
  assert.throws(
    () => dependenciesFromDerivation({ ...BASE, obligationIds: throwingElem }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_GRAPH_INVALID' &&
      err.path === 'derivation.obligationIds.0'
  );

  const withGetter = {
    ...BASE,
    obligationIds: [],
  };
  let seenThis = null;
  Object.defineProperty(withGetter.obligationIds, '0', {
    enumerable: true,
    configurable: true,
    get() {
      seenThis = this;
      return 'o-getter';
    },
  });
  Object.defineProperty(Object.prototype, 'value', {
    value: 'polluted',
    configurable: true,
    writable: true,
  });
  try {
    assert.deepEqual(dependenciesFromDerivation(withGetter).obligationIds, [
      'o-getter',
    ]);
    assert.equal(seenThis, withGetter.obligationIds);
  } finally {
    delete Object.prototype.value;
  }
});
