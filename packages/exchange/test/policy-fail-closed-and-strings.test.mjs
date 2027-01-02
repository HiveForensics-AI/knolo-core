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

test('evaluateReceivePolicy rejects exotic built-ins, custom prototypes, sparse lists, and 0 -> -0 length mutations', async () => {
  class CustomRecord {}
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const rejected = Promise.reject(new Error('handled-exotic'));
    rejected.catch(() => {});

    async function* asyncGen() {
      yield 1;
    }

    const exoticFactories = [
      () => new Date(),
      () => /abc/,
      () => new Map(),
      () => new Set(),
      () => new WeakMap(),
      () => new WeakSet(),
      () => new WeakRef({}),
      () => new FinalizationRegistry(() => {}),
      () => new Error('boom'),
      () => rejected,
      () => new Uint8Array(2),
      () => new ArrayBuffer(4),
      () => new DataView(new ArrayBuffer(4)),
      () => new Number(1),
      () => new String('x'),
      () => new Boolean(true),
      () => new URL('https://example.test'),
      () => new URLSearchParams('a=1'),
      () => new DOMException('dom'),
      () => new AbortController(),
      () => new AbortController().signal,
      () => new Blob(['hi']),
      () => new TextEncoder(),
      () => new TextDecoder(),
      () => new ReadableStream(),
      () => new Map().entries(),
      () => new Set().values(),
      () =>
        (function* () {
          yield 1;
        })(),
      () => [][Symbol.iterator](),
      () => ''[Symbol.iterator](),
      () => ''.matchAll(/a/g),
      () => asyncGen(),
      () => ({ ...BASE_POLICY, [Symbol.toStringTag]: 'Spoof' }),
    ];

    for (const make of exoticFactories) {
      for (const proto of [null, Object.prototype, undefined]) {
        const policyCandidate = make();
        if (proto !== undefined) {
          Object.setPrototypeOf(policyCandidate, proto);
        }
        try {
          Object.assign(policyCandidate, BASE_POLICY);
        } catch {
          /* read-only exotic */
        }
        assert.deepEqual(evaluateReceivePolicy(policyCandidate, BASE_OFFER), {
          ok: false,
          code: 'policy-denied',
        });

        const offerCandidate = make();
        if (proto !== undefined) {
          Object.setPrototypeOf(offerCandidate, proto);
        }
        try {
          Object.assign(offerCandidate, BASE_OFFER);
        } catch {
          /* read-only exotic */
        }
        assert.deepEqual(evaluateReceivePolicy(BASE_POLICY, offerCandidate), {
          ok: false,
          code: 'policy-denied',
        });
      }
    }

    // Custom-prototype class instances must fail closed.
    assert.deepEqual(
      evaluateReceivePolicy(
        Object.assign(new CustomRecord(), BASE_POLICY),
        BASE_OFFER
      ),
      { ok: false, code: 'policy-denied' }
    );
    assert.deepEqual(
      evaluateReceivePolicy(
        BASE_POLICY,
        Object.assign(new CustomRecord(), BASE_OFFER)
      ),
      { ok: false, code: 'policy-denied' }
    );

    // Null-prototype plain records remain valid.
    const nullPolicy = Object.assign(Object.create(null), BASE_POLICY);
    const nullOffer = Object.assign(Object.create(null), BASE_OFFER);
    assert.deepEqual(evaluateReceivePolicy(nullPolicy, nullOffer), {
      ok: true,
      rule: 'receive',
    });

    // O(1) sparse array denial.
    const sparse = [];
    sparse.length = 10_000_000;
    assert.deepEqual(
      evaluateReceivePolicy({ ...BASE_POLICY, senders: sparse }, BASE_OFFER),
      { ok: false, code: 'policy-denied' }
    );

    // 0 -> -0 length mutation on namespaces must fail closed.
    let lenReads = 0;
    const negZeroMutatingNamespaces = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.deepEqual(
      evaluateReceivePolicy(
        { ...BASE_POLICY, namespaces: negZeroMutatingNamespaces },
        BASE_OFFER
      ),
      { ok: false, code: 'policy-denied' }
    );

    // maxBytes: -0 denied explicitly.
    assert.deepEqual(
      evaluateReceivePolicy({ ...BASE_POLICY, maxBytes: -0 }, BASE_OFFER),
      { ok: false, code: 'policy-denied' }
    );

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
