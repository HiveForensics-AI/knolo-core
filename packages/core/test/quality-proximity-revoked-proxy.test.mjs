import assert from 'node:assert/strict';
import test from 'node:test';
import { minCoverSpan } from '../dist/quality/proximity.js';

test('minCoverSpan returns null instead of throwing on a revoked Proxy position list', () => {
  const revokedList = Proxy.revocable([1, 2, 3], {});
  revokedList.revoke();
  const mapWithRevoked = new Map([
    [1, [1, 5]],
    [2, revokedList.proxy],
  ]);
  assert.equal(minCoverSpan(mapWithRevoked), null);
});
