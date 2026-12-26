import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateReceivePolicy } from '../dist/policy.js';

const BASE_POLICY = {
  senders: ['agent-a'],
  kinds: ['knowledge-image'],
  maxBytes: 1024,
  namespaces: ['contracts'],
};

const BASE_OFFER = {
  sender: 'agent-a',
  artifactKind: 'knowledge-image',
  sizeBytes: 128,
  namespace: 'contracts',
};

test('evaluateReceivePolicy fails closed with policy-denied on revoked Proxies, throwing getters, and invalid Proxy array lengths', () => {
  const { proxy: revokedPolicy, revoke: revokePolicy } = Proxy.revocable(
    BASE_POLICY,
    {}
  );
  revokePolicy();
  assert.deepEqual(evaluateReceivePolicy(revokedPolicy, BASE_OFFER), {
    ok: false,
    code: 'policy-denied',
  });

  const { proxy: revokedOffer, revoke: revokeOffer } = Proxy.revocable(
    BASE_OFFER,
    {}
  );
  revokeOffer();
  assert.deepEqual(evaluateReceivePolicy(BASE_POLICY, revokedOffer), {
    ok: false,
    code: 'policy-denied',
  });

  const throwingPolicy = {
    ...BASE_POLICY,
    get senders() {
      throw new TypeError('getter-boom');
    },
  };
  assert.deepEqual(evaluateReceivePolicy(throwingPolicy, BASE_OFFER), {
    ok: false,
    code: 'policy-denied',
  });

  const throwingOffer = {
    ...BASE_OFFER,
    get sender() {
      throw new TypeError('offer-boom');
    },
  };
  assert.deepEqual(evaluateReceivePolicy(BASE_POLICY, throwingOffer), {
    ok: false,
    code: 'policy-denied',
  });

  for (const badLen of [Number.NaN, -1, -0, Number.POSITIVE_INFINITY, 1.5]) {
    const badArr = new Proxy(['agent-a'], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.deepEqual(
      evaluateReceivePolicy({ ...BASE_POLICY, senders: badArr }, BASE_OFFER),
      { ok: false, code: 'policy-denied' }
    );
  }
});

test('evaluateReceivePolicy denies NUL bytes, control characters, and lone UTF-16 surrogates while preserving valid Unicode', () => {
  for (const bad of [
    'agent\u0000a',
    'agent\na',
    'agent\u009ba',
    'agent\uD800a',
    'agent\uDC00a',
  ]) {
    assert.deepEqual(
      evaluateReceivePolicy(
        { ...BASE_POLICY, senders: [bad] },
        { ...BASE_OFFER, sender: bad }
      ),
      { ok: false, code: 'policy-denied' }
    );
    assert.deepEqual(
      evaluateReceivePolicy(
        { ...BASE_POLICY, namespaces: [bad] },
        { ...BASE_OFFER, namespace: bad }
      ),
      { ok: false, code: 'policy-denied' }
    );
  }

  const astral = 'agent-\uD83D\uDE80';
  assert.deepEqual(
    evaluateReceivePolicy(
      { ...BASE_POLICY, senders: [astral] },
      { ...BASE_OFFER, sender: astral }
    ),
    { ok: true, rule: 'receive' }
  );
});
