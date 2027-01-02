import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeVqfEventPayload } from '../dist/compression/vqf1/event_codec.js';

test('encodeVqfEventPayload fails closed on revoked Proxy', () => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  assert.throws(() => encodeVqfEventPayload(proxy), /VQF/);
});
