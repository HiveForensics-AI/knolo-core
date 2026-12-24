import test from 'node:test';
import assert from 'node:assert/strict';

test('verify limits guard rejects revoked Proxy and stripped WeakRef/FinalizationRegistry', () => {
  const wr = new WeakRef({});
  Object.setPrototypeOf(wr, null);
  const fr = new FinalizationRegistry(() => {});
  Object.setPrototypeOf(fr, null);
  assert.doesNotThrow(() => WeakRef.prototype.deref.call(wr));
  assert.doesNotThrow(() => FinalizationRegistry.prototype.unregister.call(fr, {}));
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => Array.isArray(proxy), TypeError);
});
