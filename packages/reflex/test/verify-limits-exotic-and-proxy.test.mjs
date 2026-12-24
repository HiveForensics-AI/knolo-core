import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyReflexImageV1 } from '../dist/index.js';

test('verifyReflexImageV1 rejects stripped WeakRef, stripped FinalizationRegistry, and revoked Proxy', () => {
  const wr = new WeakRef({});
  Object.setPrototypeOf(wr, null);
  const fr = new FinalizationRegistry(() => {});
  Object.setPrototypeOf(fr, null);
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.throws(() => verifyReflexImageV1(wr));
  assert.throws(() => verifyReflexImageV1(fr));
  assert.throws(() => verifyReflexImageV1(proxy));
});
