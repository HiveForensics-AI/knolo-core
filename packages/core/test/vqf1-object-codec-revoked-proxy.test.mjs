import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeVqfObjectPayload } from '../dist/compression/vqf1/object_codec.js';

test('encodeVqfObjectPayload fails closed on revoked Proxy', () => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  assert.throws(() => encodeVqfObjectPayload(proxy), /VQF/);
});
