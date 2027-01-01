import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { minCoverSpan } from '../dist/quality/proximity.js';

test('minCoverSpan uses intrinsic Map slots to reject forged Map prototypes and accept cross-realm/shadowed Maps', () => {
  const forged = Object.create(Map.prototype);
  assert.equal(forged instanceof Map, true);
  assert.equal(minCoverSpan(forged), null);

  const crossRealmMap = vm.runInNewContext(
    'new Map([[1, [2, 10]], [2, [5, 20]]])'
  );
  assert.equal(crossRealmMap instanceof Map, false);
  assert.equal(minCoverSpan(crossRealmMap), 3);

  const shadowed = new Map([
    [1, [1, 8]],
    [2, [4, 15]],
  ]);
  Object.defineProperty(shadowed, 'size', { get: () => 0 });
  Object.defineProperty(shadowed, 'values', {
    value: () => {
      throw new Error('should not call shadowed values');
    },
  });
  assert.equal(minCoverSpan(shadowed), 3);
});
