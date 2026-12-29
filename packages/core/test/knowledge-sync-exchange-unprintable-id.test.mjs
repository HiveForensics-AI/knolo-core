import assert from 'node:assert/strict';
import test from 'node:test';
import { KnowledgeSyncReplayCacheV1 } from '../dist/index.js';

test('acceptVerifiedRequest rejects a request id that cannot be stringified', () => {
  const cache = new KnowledgeSyncReplayCacheV1();
  assert.throws(
    () =>
      cache.acceptVerifiedRequest(
        { requestId: Object.create(null), expiresAt: 100 },
        1
      ),
    { name: 'Error', message: 'Invalid digest: [unprintable]' }
  );
  assert.equal(cache.size, 0);
});
