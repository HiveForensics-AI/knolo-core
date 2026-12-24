import test from 'node:test';
import assert from 'node:assert/strict';

test('revoked Proxy throws TypeError from Array.isArray unless guarded', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => Array.isArray(proxy), TypeError);
});
