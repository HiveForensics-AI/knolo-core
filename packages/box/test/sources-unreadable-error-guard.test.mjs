import assert from 'node:assert/strict';
import test from 'node:test';
import { isUnreadableSource } from '../dist/sources.js';

test('isUnreadableSource returns false safely for unprintable code values, throwing getters, and revoked proxies', () => {
  assert.equal(isUnreadableSource({ code: 'ENOENT' }), true);
  assert.equal(isUnreadableSource({ code: 'EACCES' }), true);
  assert.equal(isUnreadableSource({ code: Object.create(null) }), false);
  assert.equal(isUnreadableSource({ code: Symbol('ENOENT') }), false);
  assert.equal(
    isUnreadableSource({
      get code() {
        throw new Error('boom');
      },
    }),
    false
  );
  const { proxy, revoke } = Proxy.revocable({ code: 'ENOENT' }, {});
  revoke();
  assert.equal(isUnreadableSource(proxy), false);
});
