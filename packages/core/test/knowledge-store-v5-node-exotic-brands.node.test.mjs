import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { DurableKnowledgeImageStoreV5 } from '../dist/node.js';

test('DurableKnowledgeImageStoreV5.open rejects prototype-stripped exotic built-in options objects', () => {
  const strippedDate = Object.assign(
    Object.setPrototypeOf(new Date(0), Object.prototype),
    { lockTimeoutMs: 50 }
  );
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    { lockTimeoutMs: 50 }
  );
  const crossReg = Object.assign(
    vm.runInNewContext(
      'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
    ),
    { lockTimeoutMs: 50 }
  );
  const revoked = Proxy.revocable({ lockTimeoutMs: 50 }, {});
  revoked.revoke();

  for (const exotic of [strippedDate, strippedWeakRef, crossReg, revoked.proxy]) {
    assert.throws(() =>
      DurableKnowledgeImageStoreV5.open('/tmp/knolo-exotic-store.knolo', exotic)
    );
  }
});
