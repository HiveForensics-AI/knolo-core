import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  authorityEnvelopeRootV1,
  delegationRootV1,
  verifyKnowledgeAuthorityEnvelopeV5,
} from '../dist/index.js';

test('V5 authority entrypoints reject prototype-stripped exotic built-ins', () => {
  const strippedDate = Object.setPrototypeOf(new Date(0), Object.prototype);
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), Object.prototype);
  const crossReg = vm.runInNewContext(
    'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
  );
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  for (const exotic of [strippedDate, strippedWeakRef, crossReg, revoked.proxy]) {
    assert.throws(() => authorityEnvelopeRootV1(exotic));
    assert.throws(() => delegationRootV1(exotic));
    assert.throws(() =>
      verifyKnowledgeAuthorityEnvelopeV5(exotic, {
        now: 1,
        resolveKey: () => undefined,
        verifySignature: () => false,
      })
    );
    assert.throws(() => verifyKnowledgeAuthorityEnvelopeV5({}, exotic));
  }
});
