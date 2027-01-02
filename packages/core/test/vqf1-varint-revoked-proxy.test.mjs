import test from 'node:test';
import assert from 'node:assert/strict';
import { writeUVarint } from '../dist/compression/vqf1/varint.js';

test('writeUVarint fails closed on revoked Proxy output', () => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  assert.throws(() => writeUVarint(1, proxy), /VQF varint output must be an array/);
});
