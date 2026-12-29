import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateReceivePolicy } from '../dist/policy.js';

const validPolicy = {
  senders: ['agent-a'],
  kinds: ['knowledge-image'],
  namespaces: ['contracts'],
  maxBytes: 1024,
};

const validOffer = {
  sender: 'agent-a',
  artifactKind: 'knowledge-image',
  sizeBytes: 128,
  namespace: 'contracts',
};

test('evaluateReceivePolicy rejects exotic, reparented, tag-spoofed built-ins, arguments, and revoked Proxies', () => {
  assert.deepEqual(evaluateReceivePolicy(validPolicy, validOffer), { ok: true, rule: 'receive' });

  const strippedErr = Object.assign(new Error('x'), validPolicy);
  Object.setPrototypeOf(strippedErr, null);

  const tagSpoofedErr = Object.assign(new Error('x'), validPolicy, {
    [Symbol.toStringTag]: 'Object',
  });

  const reparentedDate = Object.assign(new Date(), validOffer);
  Object.setPrototypeOf(reparentedDate, Object.prototype);

  const fakeArgs = (function () {
    return Object.assign(arguments, validOffer);
  })();

  const { proxy: revoked, revoke } = Proxy.revocable(validPolicy, {});
  revoke();

  const rejectedPolicy = Promise.reject(new Error('probe'));
  rejectedPolicy.catch(() => {});
  const strippedWeakRefPolicy = Object.assign(Object.setPrototypeOf(new WeakRef({}), null), validPolicy);
  const strippedRegPolicy = Object.assign(Object.setPrototypeOf(new FinalizationRegistry(() => {}), null), validPolicy);
  const strippedPromisePolicy = Object.assign(Object.setPrototypeOf(Promise.resolve(), null), validPolicy);
  const strippedRejectedPolicy = Object.assign(Object.setPrototypeOf(rejectedPolicy, null), validPolicy);

  for (const bad of [
    strippedErr,
    tagSpoofedErr,
    reparentedDate,
    fakeArgs,
    revoked,
    strippedWeakRefPolicy,
    strippedRegPolicy,
    strippedPromisePolicy,
    strippedRejectedPolicy,
  ]) {
    assert.deepEqual(evaluateReceivePolicy(bad, validOffer), { ok: false, code: 'policy-denied' });
  }

  const rejectedOffer = Promise.reject(new Error('probe'));
  rejectedOffer.catch(() => {});
  for (const bad of [
    strippedErr,
    tagSpoofedErr,
    reparentedDate,
    fakeArgs,
    revoked,
    Object.assign(Object.setPrototypeOf(new WeakRef({}), null), validOffer),
    Object.assign(Object.setPrototypeOf(new FinalizationRegistry(() => {}), null), validOffer),
    Object.assign(Object.setPrototypeOf(Promise.resolve(), null), validOffer),
    Object.assign(Object.setPrototypeOf(rejectedOffer, null), validOffer),
  ]) {
    assert.deepEqual(evaluateReceivePolicy(validPolicy, bad), { ok: false, code: 'policy-denied' });
  }
});

test('evaluateReceivePolicy fails closed on throwing getters and -0 bounds', () => {
  const throwingOffer = {
    get sender() {
      throw new Error('getter exploded');
    },
    artifactKind: 'knowledge-image',
    sizeBytes: 10,
    namespace: 'contracts',
  };
  assert.deepEqual(evaluateReceivePolicy(validPolicy, throwingOffer), {
    ok: false,
    code: 'policy-denied',
  });
  assert.deepEqual(
    evaluateReceivePolicy({ ...validPolicy, maxBytes: -0 }, validOffer),
    { ok: false, code: 'policy-denied' }
  );
});
