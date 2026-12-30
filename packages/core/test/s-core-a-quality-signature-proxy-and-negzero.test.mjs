import assert from 'node:assert/strict';
import test from 'node:test';
import { knsDistance, knsSignature } from '../dist/quality/signature.js';

test('knsDistance throws domain TypeError on revoked proxies and throwing proxy traps', () => {
  const rev = Proxy.revocable([1, 2, 3], {});
  rev.revoke();
  assert.throws(
    () => knsDistance(rev.proxy, [1, 2, 3]),
    (err) =>
      err instanceof TypeError &&
      err.message === 'KNS signatures must be 3-element numeric tuples.'
  );
  assert.throws(
    () => knsDistance([1, 2, 3], rev.proxy),
    (err) =>
      err instanceof TypeError &&
      err.message === 'KNS signatures must be 3-element numeric tuples.'
  );

  const throwingDesc = new Proxy([1, 2, 3], {
    getOwnPropertyDescriptor() {
      throw new Error('trap boom');
    },
  });
  assert.throws(
    () => knsDistance(throwingDesc, [1, 2, 3]),
    (err) =>
      err instanceof TypeError &&
      err.message === 'KNS signatures must be 3-element numeric tuples.'
  );

  let lenCalls = 0;
  const mutLen = new Proxy([1, 2, 3], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenCalls += 1;
        return lenCalls === 1 ? 3 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => knsDistance(mutLen, [1, 2, 3]),
    (err) =>
      err instanceof TypeError &&
      err.message === 'KNS signatures must be 3-element numeric tuples.'
  );
});

test('knsDistance snapshots each tuple strictly once and rejects -0 and sparse elements', () => {
  let readsA = 0;
  let readsB = 0;
  const makeTuple = (vals, inc) => {
    const arr = [0, 0, 0];
    for (let i = 0; i < 3; i += 1) {
      Object.defineProperty(arr, String(i), {
        enumerable: true,
        configurable: true,
        get() {
          inc();
          return vals[i];
        },
      });
    }
    return arr;
  };
  const a = makeTuple([10, 20, 30], () => {
    readsA += 1;
  });
  const b = makeTuple([10, 20, 30], () => {
    readsB += 1;
  });
  assert.equal(knsDistance(a, b), 0);
  assert.equal(readsA, 3);
  assert.equal(readsB, 3);

  assert.throws(() => knsDistance([-0, 0, 0], [0, 0, 0]), RangeError);
  assert.throws(() => knsDistance([0, 0, 0], [0, -0, 0]), RangeError);
  const sparse = [1, , 3];
  assert.throws(() => knsDistance(sparse, [1, 2, 3]), RangeError);

  const s1 = knsSignature('alpha');
  const s2 = knsSignature('beta');
  assert.equal(knsDistance(s1, s2), knsDistance(s2, s1));
});
