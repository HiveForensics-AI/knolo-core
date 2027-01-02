import test from 'node:test';
import assert from 'node:assert/strict';
import { writeIncreasingUIntList } from '../dist/compression/vqf1/integer_list.js';

test('writeIncreasingUIntList fails closed on revoked Proxy', () => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  assert.throws(() => writeIncreasingUIntList([], proxy), /VQF/);
});
