import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorityEnvelopeV5,
  verifyKnowledgeAuthorityEnvelopeV5Async,
} from '../dist/index.js';

function fixture() {
  const policy = { version: 1, default: 'deny', rules: [{ effect: 'allow', action: 'query', principal: 'alice' }] };
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('alpha'), meta: {} }],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(image, query, policy, 'alice');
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
  return { image, query, policy, authorization, envelope, options };
}

test('V5 authority verification rejects malformed options, empty keys, blank strings, negative/-0 timestamps, and prototype-inherited envelopes', async () => {
  const { image, query, policy, authorization, envelope, options } = fixture();

  // Malformed options fail closed with explicit validation error (sync and async).
  for (const badOpts of [null, undefined, [], Object.create(options), { ...options, resolveKey: null }, { ...options, verifySignature: 'yes' }]) {
    assert.throws(
      () => verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, envelope, badOpts),
      /Malformed V5 authority verification options/i,
    );
    await assert.rejects(
      () => verifyKnowledgeAuthorityEnvelopeV5Async(image, query, policy, authorization, envelope, badOpts),
      /Malformed V5 authority verification options/i,
    );
  }

  // Zero-length resolved keys must be rejected.
  const emptyKeyOpts = { ...options, resolveKey: () => new Uint8Array(0) };
  assert.throws(
    () => verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, envelope, emptyKeyOpts),
    /signature verification failed/i,
  );
  await assert.rejects(
    () => verifyKnowledgeAuthorityEnvelopeV5Async(image, query, policy, authorization, envelope, emptyKeyOpts),
    /signature verification failed/i,
  );

  // Prototype-inherited envelopes and blank string fields fail closed.
  assert.throws(
    () => verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, Object.create(envelope), options),
    /Malformed V5 authority envelope/i,
  );
  assert.throws(
    () => verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, { ...envelope, issuer: '   ' }, options),
    /Malformed V5 authority envelope/i,
  );
  assert.throws(
    () => verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, { ...envelope, algorithm: '  ' }, options),
    /Malformed V5 authority envelope/i,
  );
  assert.throws(
    () => verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, { ...envelope, keyId: '  ' }, options),
    /Malformed V5 authority envelope/i,
  );

  // Negative and -0 timestamps fail closed.
  assert.throws(
    () => verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, { ...envelope, issuedAt: -10 }, { ...options, now: -5 }),
    /validity window/i,
  );
  assert.throws(
    () => verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, { ...envelope, issuedAt: -0 }, options),
    /validity window/i,
  );
  assert.throws(
    () => verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, envelope, { ...options, now: -0 }),
    /validity window/i,
  );

  // Valid envelope passes.
  assert.equal(verifyKnowledgeAuthorityEnvelopeV5(image, query, policy, authorization, envelope, options).valid, true);
});
