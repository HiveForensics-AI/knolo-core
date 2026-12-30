import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  authorityEnvelopePayloadV1,
  authorityEnvelopeRootV1,
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorityEnvelopeV5,
  verifyKnowledgeAuthorityEnvelopeV5Async,
} from '../dist/index.js';

const NOOP = () => {};

function makeFixture() {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha record'),
        meta: {},
      },
    ],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  );
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authorization.authorizationRoot,
    issuedAt: 0,
    expiresAt: 200,
    algorithm: 'test-v1',
    delegations: [],
    signature: Uint8Array.from([1, 2, 3]),
  };
  const options = {
    now: 100,
    resolveKey: () => Uint8Array.from([9, 8, 7]),
    verifySignature: () => true,
  };
  return { policy, image, query, authorization, envelope, options };
}

function makeRevokedProxy(target) {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy;
}

function stripProto(value, extra = {}) {
  Object.setPrototypeOf(value, null);
  return Object.assign(value, extra);
}

test('authority V5 entrypoints reject revoked Proxies with structured Error (never raw TypeError)', async () => {
  const { policy, image, query, authorization, envelope, options } =
    makeFixture();
  const revokedObj = makeRevokedProxy({});
  const revokedArr = makeRevokedProxy([]);

  assert.throws(
    () => authorityEnvelopeRootV1({ ...envelope, delegations: revokedArr }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 authority envelope/i.test(err.message)
  );
  assert.throws(
    () => authorityEnvelopePayloadV1({ ...envelope, delegations: revokedArr }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 authority envelope/i.test(err.message)
  );
  assert.throws(
    () => authorityEnvelopeRootV1(revokedObj),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 authority envelope/i.test(err.message)
  );

  // Revoked Proxy in image, options, envelope, delegations, policy.rules, query, authorization
  const cases = [
    [
      () =>
        verifyKnowledgeAuthorityEnvelopeV5(
          revokedObj,
          query,
          policy,
          authorization,
          envelope,
          options
        ),
      /Malformed V5 knowledge image/i,
    ],
    [
      () =>
        verifyKnowledgeAuthorityEnvelopeV5(
          image,
          query,
          policy,
          authorization,
          envelope,
          revokedObj
        ),
      /Malformed V5 authority verification options/i,
    ],
    [
      () =>
        verifyKnowledgeAuthorityEnvelopeV5(
          image,
          query,
          policy,
          authorization,
          { ...envelope, delegations: revokedArr },
          options
        ),
      /Malformed V5 authority envelope/i,
    ],
    [
      () =>
        verifyKnowledgeAuthorityEnvelopeV5(
          image,
          query,
          { ...policy, rules: revokedArr },
          authorization,
          envelope,
          options
        ),
      /Malformed V5 authority policy/i,
    ],
    [
      () =>
        verifyKnowledgeAuthorityEnvelopeV5(
          image,
          { ...query, hits: revokedArr },
          policy,
          authorization,
          envelope,
          options
        ),
      /Malformed V5 query result/i,
    ],
    [
      () =>
        verifyKnowledgeAuthorityEnvelopeV5(
          image,
          query,
          policy,
          revokedObj,
          envelope,
          options
        ),
      /Malformed V5 authorization result/i,
    ],
  ];

  for (const [fn, pattern] of cases) {
    assert.throws(
      fn,
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        pattern.test(err.message)
    );
  }

  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5Async(
        image,
        query,
        { ...policy, rules: revokedArr },
        authorization,
        envelope,
        { ...options, verifySignature: async () => true }
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 authority policy/i.test(err.message)
  );
});

test('clonePlainJsonValue avoids pre-allocating untrusted array lengths, defeats sparse arrays in O(populated) time, and rejects -0', () => {
  const { policy, image, query, authorization, envelope, options } =
    makeFixture();

  // Huge length Proxy (> 2^32 - 1) previously threw raw RangeError: Invalid array length
  // from `new Array(length)` before any dense check.
  const hugeLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 5_000_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        { ...query, hits: hugeLenProxy },
        policy,
        authorization,
        envelope,
        options
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /Malformed V5 query result/i.test(err.message)
  );

  // Sparse array with populated index 0 and high index must fail fast without allocating 12M slots.
  const sparseHits = [];
  sparseHits[0] = { id: 'a' };
  sparseHits[12_000_000] = { id: 'b' };
  const t0 = performance.now();
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        { ...query, hits: sparseHits },
        policy,
        authorization,
        envelope,
        options
      ),
    /Malformed V5 query result/i
  );
  const sparseMs = performance.now() - t0;
  assert.ok(
    sparseMs < 250,
    `sparse query.hits took ${sparseMs.toFixed(1)}ms (expected < 250ms)`
  );

  // -0 inside query result or authorization result must be rejected by clonePlainJsonValue.
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        { ...query, extraNegZero: -0 },
        policy,
        authorization,
        envelope,
        options
      ),
    /Malformed V5 query result/i
  );
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        query,
        policy,
        { ...authorization, extraNegZero: -0 },
        envelope,
        options
      ),
    /Malformed V5 authorization result/i
  );

  // 0 -> -0 Proxy length mutation on query.hits and policy.rules fails closed.
  function makeNegZeroLenProxy() {
    let reads = 0;
    return new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          reads += 1;
          return reads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
  }
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        { ...query, hits: makeNegZeroLenProxy() },
        policy,
        authorization,
        envelope,
        options
      ),
    /Malformed V5 query result/i
  );
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        query,
        { ...policy, rules: makeNegZeroLenProxy() },
        authorization,
        envelope,
        options
      ),
    /Malformed V5 authority policy/i
  );
});

test('authority V5 rejects prototype-stripped exotic built-ins as plain records', () => {
  const { envelope } = makeFixture();
  const rejected = Promise.reject(new Error('rejected-fixture'));
  rejected.catch(NOOP);

  const exotics = [
    stripProto(new Error('e', { cause: () => {} }), {
      [Symbol.toStringTag]: 'Object',
    }),
    stripProto(new DOMException('dom')),
    Object.setPrototypeOf(new DOMException('dom-obj'), Object.prototype),
    stripProto(new WeakRef({})),
    stripProto(new FinalizationRegistry(NOOP)),
    stripProto(rejected),
    stripProto(new URL('https://example.com')),
    stripProto(new URLSearchParams('a=1')),
    stripProto(new AbortController()),
    stripProto(new AbortController().signal),
    stripProto(new Blob(['x'])),
    stripProto(new Map().entries()),
    stripProto(new Set().values()),
    stripProto(vm.runInNewContext('new WeakRef({})')),
  ];

  for (const exotic of exotics) {
    Object.assign(exotic, envelope);
    assert.throws(
      () => authorityEnvelopeRootV1(exotic),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Malformed V5 authority envelope/i.test(err.message)
    );
  }

  // Plain object carrying DOMException-like field names must not false-positive.
  const root = authorityEnvelopeRootV1({
    ...envelope,
    name: 'x',
    message: 'y',
    code: 1,
  });
  assert.match(root, /^sha256-[0-9a-f]{64}$/);
});
