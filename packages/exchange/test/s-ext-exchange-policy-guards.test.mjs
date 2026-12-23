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

  for (const bad of [strippedErr, tagSpoofedErr, reparentedDate, fakeArgs, revoked]) {
    assert.deepEqual(evaluateReceivePolicy(bad, validOffer), { ok: false, code: 'policy-denied' });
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
