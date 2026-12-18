import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorityEnvelopeV5,
  verifyKnowledgeAuthorityEnvelopeV5Async,
} from '../dist/index.js';

test('V5 authority signature verification rejects async or truthy non-boolean verifier returns', async () => {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const img = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha'),
        meta: {},
      },
    ],
  });
  const query = queryKnowledgeImageV5(img, 'FROM chunk SEARCH "alpha"');
  const authz = evaluateKnowledgeQueryPolicyV5(img, query, policy, 'alice');
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authz.authorizationRoot,
    issuedAt: 0,
    expiresAt: 200,
    algorithm: 'test-v1',
    delegations: [],
    signature: Uint8Array.from([0xde, 0xad]),
  };
  const baseOpts = {
    now: 100,
    resolveKey: () => Uint8Array.from([1]),
  };

  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(img, query, policy, authz, envelope, {
        ...baseOpts,
        verifySignature: async () => false,
      }),
    /signature verification failed/
  );
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(img, query, policy, authz, envelope, {
        ...baseOpts,
        verifySignature: () => 'false',
      }),
    /signature verification failed/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5Async(img, query, policy, authz, envelope, {
        ...baseOpts,
        verifySignature: async () => 'false',
      }),
    /signature verification failed/
  );

  const okSync = verifyKnowledgeAuthorityEnvelopeV5(img, query, policy, authz, envelope, {
    ...baseOpts,
    verifySignature: () => true,
  });
  assert.equal(okSync.valid, true);
  const okAsync = await verifyKnowledgeAuthorityEnvelopeV5Async(
    img,
    query,
    policy,
    authz,
    envelope,
    {
      ...baseOpts,
      verifySignature: async () => true,
    }
  );
  assert.equal(okAsync.valid, true);
});
