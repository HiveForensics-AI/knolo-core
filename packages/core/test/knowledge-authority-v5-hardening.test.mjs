import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  authorityEnvelopePayloadV1,
  authorityEnvelopeRootV1,
  createKnowledgeImageV5,
  delegationPayloadV1,
  delegationRootV1,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorityEnvelopeV5,
  verifyKnowledgeAuthorityEnvelopeV5Async,
} from '../dist/index.js';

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

test('verifyKnowledgeAuthorityEnvelopeV5 blocks authorization getter TOCTOU and toJSON spoofing', async () => {
  const { policy, image, query, authorization, envelope, options } = makeFixture();

  // 1) Own toJSON returning alice's authorization while live fields claim bob.
  const spoofedToJson = {
    ...authorization,
    principal: 'bob',
    toJSON() {
      return authorization;
    },
  };
  const bobEnvelope = { ...envelope, subject: 'bob' };
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        query,
        policy,
        spoofedToJson,
        bobEnvelope,
        options
      ),
    /Malformed V5 authorization result/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5Async(
        image,
        query,
        policy,
        spoofedToJson,
        bobEnvelope,
        { ...options, verifySignature: async () => true }
      ),
    /Malformed V5 authorization result/i
  );

  // 2) Getter on authorization.principal returning 'alice' first, then 'bob' on later reads.
  let principalReads = 0;
  const getterAuth = { ...authorization };
  Object.defineProperty(getterAuth, 'principal', {
    enumerable: true,
    configurable: true,
    get() {
      principalReads += 1;
      return principalReads <= 2 ? 'alice' : 'bob';
    },
  });
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        query,
        policy,
        getterAuth,
        bobEnvelope,
        options
      ),
    /subject does not match/i
  );
  assert.equal(principalReads, 1);
});

test('verifyKnowledgeAuthorityEnvelopeV5 reads envelope, delegation, and options fields once', () => {
  const { policy, image, query, authorization, options } = makeFixture();

  let envExpiresReads = 0;
  let envDelegationsReads = 0;
  let delExpiresReads = 0;
  let optNowReads = 0;
  let optResolveReads = 0;
  let optVerifyReads = 0;

  const delegation = {
    version: 1,
    delegator: 'root',
    delegatee: 'alice',
    action: 'query',
    issuedAt: 0,
    algorithm: 'test-v1',
    signature: Uint8Array.from([4, 5, 6]),
  };
  Object.defineProperty(delegation, 'expiresAt', {
    enumerable: true,
    get() {
      delExpiresReads += 1;
      return delExpiresReads === 1 ? 200 : 10;
    },
  });

  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authorization.authorizationRoot,
    issuedAt: 0,
    algorithm: 'test-v1',
    signature: Uint8Array.from([1, 2, 3]),
  };
  Object.defineProperty(envelope, 'expiresAt', {
    enumerable: true,
    get() {
      envExpiresReads += 1;
      return envExpiresReads === 1 ? 200 : 10;
    },
  });
  Object.defineProperty(envelope, 'delegations', {
    enumerable: true,
    get() {
      envDelegationsReads += 1;
      return envDelegationsReads === 1 ? [delegation] : [];
    },
  });

  const guardedOpts = {};
  Object.defineProperty(guardedOpts, 'now', {
    enumerable: true,
    get() {
      optNowReads += 1;
      return optNowReads === 1 ? 100 : 999999;
    },
  });
  Object.defineProperty(guardedOpts, 'resolveKey', {
    enumerable: true,
    get() {
      optResolveReads += 1;
      return optResolveReads === 1 ? options.resolveKey : () => undefined;
    },
  });
  Object.defineProperty(guardedOpts, 'verifySignature', {
    enumerable: true,
    get() {
      optVerifyReads += 1;
      return optVerifyReads === 1 ? () => true : () => false;
    },
  });

  const verified = verifyKnowledgeAuthorityEnvelopeV5(
    image,
    query,
    policy,
    authorization,
    envelope,
    guardedOpts
  );
  assert.equal(verified.valid, true);
  assert.equal(verified.delegationDepth, 1);
  assert.equal(envExpiresReads, 1);
  assert.equal(envDelegationsReads, 1);
  assert.equal(delExpiresReads, 1);
  assert.equal(optNowReads, 1);
  assert.equal(optResolveReads, 1);
  assert.equal(optVerifyReads, 1);
});

test('verifyKnowledgeAuthorityEnvelopeV5 rejects bad expectedKeyringRoot, -0 maxDelegationDepth, OOM numbers, and detached buffers', () => {
  const { policy, image, query, authorization, envelope, options } = makeFixture();

  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, envelope, {
        ...options,
        expectedKeyringRoot: 'not-a-digest',
      }),
    /Malformed V5 authority verification options/i
  );

  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, envelope, {
        ...options,
        maxDelegationDepth: -0,
      }),
    /delegation depth/i
  );

  // Numeric OOM input and null must fail closed immediately.
  for (const badInput of [null, 1e9, 'not-an-image']) {
    assert.throws(
      () =>
        verifyKnowledgeAuthorityEnvelopeV5(
          badInput,
          query,
          policy,
          authorization,
          envelope,
          options
        ),
      /Malformed V5 knowledge image/i
    );
  }

  // Detached image buffer and detached signature/key buffers fail closed.
  const detachedImg = new Uint8Array(image.bytes);
  structuredClone(detachedImg.buffer, { transfer: [detachedImg.buffer] });
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        detachedImg,
        query,
        policy,
        authorization,
        envelope,
        options
      ),
    /Malformed V5 knowledge image/i
  );

  const detachedSig = Uint8Array.from([1, 2, 3]);
  structuredClone(detachedSig.buffer, { transfer: [detachedSig.buffer] });
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        query,
        policy,
        authorization,
        { ...envelope, signature: detachedSig },
        options
      ),
    /Malformed V5 authority envelope/i
  );

  const detachedKey = Uint8Array.from([9, 8, 7]);
  structuredClone(detachedKey.buffer, { transfer: [detachedKey.buffer] });
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, envelope, {
        ...options,
        resolveKey: () => detachedKey,
      }),
    /signature verification failed/i
  );

  // Cross-realm Uint8Array & SharedArrayBuffer-backed Uint8Array image/key/signature succeed cleanly.
  const crossImg = vm.runInNewContext(
    '(src) => { const v = new Uint8Array(src.length); v.set(src); return v; }'
  )(image.bytes);
  const crossSig = vm.runInNewContext('Uint8Array.from([1, 2, 3])');
  const crossKey = vm.runInNewContext('Uint8Array.from([9, 8, 7])');
  const sab = new SharedArrayBuffer(image.bytes.length);
  const sharedImg = new Uint8Array(sab);
  sharedImg.set(image.bytes);

  assert.equal(
    verifyKnowledgeAuthorityEnvelopeV5(
      crossImg,
      query,
      policy,
      authorization,
      { ...envelope, signature: crossSig },
      { ...options, resolveKey: () => crossKey }
    ).valid,
    true
  );
  assert.equal(
    verifyKnowledgeAuthorityEnvelopeV5(
      sharedImg,
      query,
      policy,
      authorization,
      envelope,
      options
    ).valid,
    true
  );
});

test('authority/delegation payload and root helpers reject inherited fields while preserving pre-sign empty signatures', () => {
  const preSignDelegation = {
    version: 1,
    delegator: 'root',
    delegatee: 'alice',
    action: 'query',
    issuedAt: 0,
    expiresAt: 200,
    algorithm: 'test-v1',
    signature: new Uint8Array(0),
  };
  const preSignEnvelope = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: '',
    issuedAt: 0,
    expiresAt: 200,
    algorithm: 'test-v1',
    delegations: [preSignDelegation],
    signature: new Uint8Array(0),
  };
  assert.ok(delegationPayloadV1(preSignDelegation) instanceof Uint8Array);
  assert.ok(authorityEnvelopePayloadV1(preSignEnvelope) instanceof Uint8Array);
  assert.match(delegationRootV1(preSignDelegation), /^sha256-[0-9a-f]{64}$/);
  assert.match(authorityEnvelopeRootV1(preSignEnvelope), /^sha256-[0-9a-f]{64}$/);

  // Inherited fields must be rejected.
  assert.throws(
    () => authorityEnvelopePayloadV1(Object.create(preSignEnvelope)),
    /Malformed V5 authority envelope/i
  );
  assert.throws(
    () => delegationPayloadV1(Object.create(preSignDelegation)),
    /Malformed V5 delegation/i
  );
  assert.throws(
    () =>
      authorityEnvelopeRootV1({
        ...preSignEnvelope,
        delegations: new Array(1),
      }),
    /Malformed V5 delegation/i
  );
});
