import assert from 'node:assert/strict';
import test from 'node:test';
import { knsDistance, knsSignature } from '../dist/quality/signature.js';

test('knsDistance rejects -0 elements, revoked proxies, sparse local-prototype tuples, and mid-read length mutation', () => {
  assert.throws(() => knsDistance([-0, 1, 2], [0, 1, 2]), RangeError);
  assert.throws(() => knsDistance([0, 1, 2], [0, -0, 2]), RangeError);

  const revoked = Proxy.revocable([1, 2, 3], {});
  revoked.revoke();
  assert.throws(() => knsDistance(revoked.proxy, [1, 2, 3]), /3-element numeric tuples/i);
  assert.throws(() => knsDistance([1, 2, 3], revoked.proxy), /3-element numeric tuples/i);

  // Sparse tuple with local prototype hole leak (zero Array.prototype mutation).
  const localProto = Object.create(Array.prototype);
  localProto[1] = 42;
  const sparse = Object.setPrototypeOf([1, , 3], localProto);
  assert.throws(() => knsDistance(sparse, [1, 42, 3]), RangeError);

  // Getter mutating tuple length mid-snapshot must throw TypeError.
  const mutating = [1, 2, 3];
  Object.defineProperty(mutating, 1, {
    enumerable: true,
    get() {
      mutating.length = 2;
      return 2;
    },
  });
  assert.throws(() => knsDistance(mutating, [1, 2, 3]), TypeError);

  // Single-read getter on each element must be invoked exactly once.
  let reads = 0;
  const singleRead = [10, 20, 30];
  Object.defineProperty(singleRead, 0, {
    enumerable: true,
    get() {
      reads += 1;
      return 10;
    },
  });
  assert.equal(knsDistance(singleRead, [10, 20, 30]), 0);
  assert.equal(reads, 1);

  assert.equal(knsDistance(knsSignature('hello'), knsSignature('hello')), 0);
});
