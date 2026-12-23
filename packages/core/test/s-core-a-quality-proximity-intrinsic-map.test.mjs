import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  minCoverSpan,
  proximityMultiplier,
} from '../dist/quality/proximity.js';

test('minCoverSpan iterates Map via intrinsic slots, supports cross-realm Maps, and rejects fake/shadowed/revoked Maps', () => {
  const crossRealmMap = vm.runInNewContext(
    'new Map([[1, [1, 10]], [2, [4, 12]]])'
  );
  assert.equal(minCoverSpan(crossRealmMap), 2);

  // Shadowed values/size on a genuine Map must be bypassed via intrinsic slots.
  const shadowed = new Map([
    [1, [2, 9]],
    [2, [5]],
  ]);
  shadowed.values = () => {
    throw new Error('shadowed values must not run');
  };
  Object.defineProperty(shadowed, 'size', { value: 0 });
  assert.equal(minCoverSpan(shadowed), 3);

  // Fake Map prototype, plain object, and revoked Proxy must return null cleanly.
  assert.equal(minCoverSpan(Object.create(Map.prototype)), null);
  assert.equal(minCoverSpan({ values: () => [[1], [2]] }), null);
  const revoked = Proxy.revocable(new Map([[1, [1]]]), {});
  revoked.revoke();
  assert.equal(minCoverSpan(revoked.proxy), null);
});

test('minCoverSpan ignores sparse local-prototype holes, guards span Infinity overflow, and proximityMultiplier rejects -0 and non-numbers', () => {
  // Sparse array with local prototype hole leak (no Array.prototype mutation).
  const localProto = Object.create(Array.prototype);
  localProto[0] = 5;
  const sparse = Object.setPrototypeOf([, 10], localProto);
  assert.equal(minCoverSpan(new Map([[1, sparse], [2, [8]]])), 2);

  // Huge positions whose difference overflows to Infinity must not return Infinity.
  assert.equal(
    minCoverSpan(new Map([[1, [-1e308]], [2, [1e308]]])),
    null
  );

  // Mid-iteration length mutation returns null cleanly.
  const mutArr = [1, 5];
  Object.defineProperty(mutArr, 1, {
    enumerable: true,
    get() {
      mutArr.length = 1;
      return 5;
    },
  });
  assert.equal(minCoverSpan(new Map([[1, mutArr], [2, [3]]])), null);

  // proximityMultiplier rejects -0 and non-number inputs safely.
  assert.equal(proximityMultiplier(-0, 0.15), 1);
  assert.equal(proximityMultiplier(2, -0), 1);
  assert.equal(proximityMultiplier('2', 0.15), 1);
  assert.equal(proximityMultiplier(2, '0.15'), 1);
});
