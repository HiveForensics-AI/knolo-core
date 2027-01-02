import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
import {
  authorityEnvelopePayloadV1,
  authoritySessionRootV1,
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthoritySessionWithEd25519,
} from '../dist/index.js';

const NOOP = () => {};
const DIGEST_A = `sha256-${'a'.repeat(64)}`;

async function makeSignedFixture() {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const publicKey = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', pair.publicKey)
  );
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('alpha'), meta: {} },
    ],
  });
  const expression = {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 10,
  };
  const query = queryKnowledgeImageV5(image, expression);
  const authorizationRoot = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  ).authorizationRoot;
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot,
    keyringRoot: DIGEST_A,
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    delegations: [],
    signature: new Uint8Array(),
  };
  envelope.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      authorityEnvelopePayloadV1(envelope)
    )
  );
  const keyring = {
    keyringRoot: DIGEST_A,
    keys: [{ principal: 'root', keyId: 'root-2026', publicKey, notBefore: 0 }],
  };
  return { policy, image, expression, envelope, keyring };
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

test('authority session entrypoints reject revoked Proxies with structured Error (never raw TypeError)', async () => {
  const { policy, image, expression, envelope, keyring } =
    await makeSignedFixture();
  const revokedObj = makeRevokedProxy({});
  const revokedArr = makeRevokedProxy([]);

  assert.throws(
    () => authoritySessionRootV1(revokedObj),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 authority session root input/i.test(err.message)
  );

  const cases = [
    [revokedObj, /Malformed V5 authority session input/i],
    [
      {
        image,
        expression,
        policy: { ...policy, rules: revokedArr },
        envelope,
        now: 150,
      },
      /Malformed V5 authority session policy/i,
    ],
    [
      {
        image,
        expression,
        policy,
        envelope: { ...envelope, delegations: revokedArr },
        now: 150,
      },
      /Malformed V5 authority session envelope/i,
    ],
    [
      {
        image,
        expression: { ...expression, filters: revokedArr },
        policy,
        envelope,
        now: 150,
      },
      /Malformed V5 authority session expression/i,
    ],
    [
      { image: revokedObj, expression, policy, envelope, now: 150 },
      /Malformed V5 authority session image/i,
    ],
  ];

  for (const [badInput, pattern] of cases) {
    let called = false;
    await assert.rejects(
      () =>
        verifyKnowledgeAuthoritySessionWithEd25519(
          badInput,
          () => {
            called = true;
            return keyring;
          },
          webcrypto
        ),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        pattern.test(err.message)
    );
    assert.equal(called, false);
  }
});

test('clonePlainRecord rejects huge-length Proxies without RangeError, sparse arrays in O(populated) time, and NaN/Infinity/-0 numbers', async () => {
  const { policy, image, expression, envelope, keyring } =
    await makeSignedFixture();

  // Huge length Proxy (> 2^32 - 1) previously threw raw RangeError: Invalid array length
  // from `new Array(value.length)` before checking bounds or density.
  const hugeLenProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 5_000_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        {
          image,
          expression: { ...expression, filters: hugeLenProxy },
          policy,
          envelope,
          now: 150,
        },
        () => keyring,
        webcrypto
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /Malformed V5 authority session expression/i.test(err.message)
  );

  // Sparse array with populated index 0 and high index must fail fast without allocating 12M slots.
  const sparseFilters = [];
  sparseFilters[0] = { field: 'a', op: 'eq', value: '1' };
  sparseFilters[12_000_000] = { field: 'b', op: 'eq', value: '2' };
  const t0 = performance.now();
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        {
          image,
          expression: { ...expression, filters: sparseFilters },
          policy,
          envelope,
          now: 150,
        },
        () => keyring,
        webcrypto
      ),
    /Malformed V5 authority session expression/i
  );
  const sparseMs = performance.now() - t0;
  assert.ok(
    sparseMs < 250,
    `sparse expression.filters took ${sparseMs.toFixed(1)}ms (expected < 250ms)`
  );

  // NaN, Infinity, -Infinity, and -0 in expression must fail upfront in clonePlainRecord
  // with 'Malformed V5 authority session expression.' instead of reaching downstream query validation.
  for (const badNum of [Number.NaN, Infinity, -Infinity, -0]) {
    let called = false;
    await assert.rejects(
      () =>
        verifyKnowledgeAuthoritySessionWithEd25519(
          {
            image,
            expression: { ...expression, badNum },
            policy,
            envelope,
            now: 150,
          },
          () => {
            called = true;
            return keyring;
          },
          webcrypto
        ),
      /Malformed V5 authority session expression/i
    );
    assert.equal(called, false);
  }

  // 0 -> -0 Proxy length mutation on filters and policy.rules must fail closed.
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
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        {
          image,
          expression: { ...expression, filters: makeNegZeroLenProxy() },
          policy,
          envelope,
          now: 150,
        },
        () => keyring,
        webcrypto
      ),
    /Malformed V5 authority session expression/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        {
          image,
          expression,
          policy: { ...policy, rules: makeNegZeroLenProxy() },
          envelope,
          now: 150,
        },
        () => keyring,
        webcrypto
      ),
    /Malformed V5 authority session policy/i
  );
});

test('authority session rejects prototype-stripped exotic built-ins without invoking Proxy get traps', async () => {
  const rejected = Promise.reject(new Error('rejected-fixture'));
  rejected.catch(NOOP);

  const exotics = [
    stripProto(new Error('e', { cause: () => {} }), {
      [Symbol.toStringTag]: 'Object',
    }),
    stripProto(new DOMException('dom')),
    Object.setPrototypeOf(new DOMException('dom'), Object.prototype),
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

  const validRoot = {
    stateRoot: DIGEST_A,
    planRoot: DIGEST_A,
    resultRoot: DIGEST_A,
    authorizationRoot: DIGEST_A,
    envelopeRoot: DIGEST_A,
    keyringRoot: DIGEST_A,
  };

  for (const exotic of exotics) {
    Object.assign(exotic, validRoot);
    assert.throws(
      () => authoritySessionRootV1(exotic),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Malformed V5 authority session root input/i.test(err.message)
    );
  }
});
