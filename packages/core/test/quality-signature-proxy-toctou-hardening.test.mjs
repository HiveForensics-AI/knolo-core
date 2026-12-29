import assert from 'node:assert/strict';
import test from 'node:test';
import { knsDistance } from '../dist/quality/signature.js';

test('knsDistance rejects revoked Proxies with contract TypeError message instead of raw V8 Proxy error', () => {
  const revoked = Proxy.revocable([0, 0, 0], {});
  revoked.revoke();
  assert.throws(
    () => knsDistance(revoked.proxy, [0, 0, 0]),
    (err) =>
      err instanceof TypeError &&
      err.message === 'KNS signatures must be 3-element numeric tuples.'
  );
  assert.throws(
    () => knsDistance([0, 0, 0], revoked.proxy),
    (err) =>
      err instanceof TypeError &&
      err.message === 'KNS signatures must be 3-element numeric tuples.'
  );
});

test('knsDistance reads each tuple element at most once (no TOCTOU double-read)', () => {
  let readsA0 = 0;
  let readsB1 = 0;
  const proxyA = new Proxy([10, 20, 30], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') readsA0 += 1;
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
    get(target, prop, receiver) {
      if (prop === '0') readsA0 += 1;
      return Reflect.get(target, prop, receiver);
    },
  });
  const proxyB = new Proxy([10, 20, 30], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '1') readsB1 += 1;
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
    get(target, prop, receiver) {
      if (prop === '1') readsB1 += 1;
      return Reflect.get(target, prop, receiver);
    },
  });

  assert.equal(knsDistance(proxyA, proxyB), 0);
  assert.equal(readsA0, 1);
  assert.equal(readsB1, 1);
});

test('knsDistance wraps throwing length/element getters into contract errors and rejects forged -0 or non-3 length', () => {
  const throwingLength = new Proxy([0, 0, 0], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('length boom');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => knsDistance(throwingLength, [0, 0, 0]),
    (err) =>
      err instanceof TypeError &&
      err.message === 'KNS signatures must be 3-element numeric tuples.'
  );

  for (const forgedLength of [-0, 2, 4, Number.NaN]) {
    const forged = new Proxy([0, 0, 0], {
      get(target, prop, receiver) {
        if (prop === 'length') return forgedLength;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () => knsDistance(forged, [0, 0, 0]),
      (err) =>
        err instanceof TypeError &&
        err.message === 'KNS signatures must be 3-element numeric tuples.'
    );
  }

  const throwingElem = [0, 0, 0];
  Object.defineProperty(throwingElem, '1', {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('coord boom');
    },
  });
  assert.throws(
    () => knsDistance(throwingElem, [0, 0, 0]),
    (err) =>
      err instanceof RangeError &&
      err.message === 'KNS signature elements must be finite numbers.'
  );
});

test('knsDistance preserves getter this-binding and resists Object.prototype.value and Object.prototype.get pollution', () => {
  const tuple = [0, 0, 0];
  let seenThis = null;
  Object.defineProperty(tuple, '0', {
    enumerable: true,
    configurable: true,
    get() {
      seenThis = this;
      return 0;
    },
  });

  const setterOnlyTuple = [0, 0, 0];
  Object.defineProperty(setterOnlyTuple, '0', {
    enumerable: true,
    configurable: true,
    set() {},
  });

  let pollutedGetCalls = 0;
  Object.defineProperty(Object.prototype, 'value', {
    value: 999,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'get', {
    value: () => {
      pollutedGetCalls += 1;
      return 0;
    },
    configurable: true,
    writable: true,
  });
  try {
    assert.equal(knsDistance(tuple, [0, 0, 0]), 0);
    assert.equal(seenThis, tuple);
    assert.throws(
      () => knsDistance(setterOnlyTuple, [0, 0, 0]),
      (err) =>
        err instanceof RangeError &&
        err.message === 'KNS signature elements must be finite numbers.'
    );
    assert.equal(pollutedGetCalls, 0);
  } finally {
    delete Object.prototype.value;
    delete Object.prototype.get;
  }
});
