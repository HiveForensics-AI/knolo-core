import assert from 'node:assert/strict';
import test from 'node:test';
import { knsDistance } from '../dist/quality/signature.js';

test('knsDistance throws domain TypeError on revoked Proxy tuples', () => {
  const revoked = Proxy.revocable([0, 0, 0], {});
  revoked.revoke();
  assert.throws(() => knsDistance(revoked.proxy, [0, 0, 0]), {
    name: 'TypeError',
    message: /3-element numeric tuples/,
  });
  assert.throws(() => knsDistance([0, 0, 0], revoked.proxy), {
    name: 'TypeError',
    message: /3-element numeric tuples/,
  });
});
