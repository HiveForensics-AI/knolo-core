import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeVqfQueryIndexPayload } from '../dist/compression/vqf1/query_index_codec.js';

test('encodeVqfQueryIndexPayload fails closed on revoked Proxy', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => encodeVqfQueryIndexPayload(proxy), /VQF/);
});
