import assert from 'node:assert/strict';
import test from 'node:test';
import {
  authorityEnvelopeRootV1,
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  knowledgePolicyRootV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorityEnvelopeV5,
  verifyKnowledgeAuthorityEnvelopeV5Async,
} from '../dist/index.js';

function makeFixture() {
  const allowPolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const denyPolicy = {
    version: 1,
    default: 'deny',
    rules: [],
  };
  const allowImg = createKnowledgeImageV5({
    policy: allowPolicy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha policy fact'),
        meta: {},
      },
    ],
  });
  const denyImg = createKnowledgeImageV5({
    policy: denyPolicy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha policy fact'),
        meta: {},
      },
    ],
  });
  return { allowPolicy, denyPolicy, allowImg, denyImg };
}

test('V5 authority verification remounts in-memory images and rejects forged policyRoot or stateRoot', async () => {
  const { allowPolicy, denyImg } = makeFixture();
  const query = queryKnowledgeImageV5(denyImg, 'FROM chunk SEARCH "alpha"');
  const forgedImg = {
    ...denyImg,
    stateRoot: `sha256-${'f'.repeat(64)}`,
    commit: {
      ...denyImg.commit,
      policyRoot: knowledgePolicyRootV5(allowPolicy),
    },
  };
  const forgedAuthz = evaluateKnowledgeQueryPolicyV5(
    forgedImg,
    query,
    allowPolicy,
    'alice'
  );
  const forgedEnv = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: forgedAuthz.authorizationRoot,
    issuedAt: 0,
    expiresAt: 200,
    algorithm: 'test-v1',
    delegations: [],
    signature: Uint8Array.from([1, 2, 3]),
  };
  const opts = {
    now: 100,
    resolveKey: () => Uint8Array.from([9]),
    verifySignature: () => true,
  };

  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        forgedImg,
        query,
        allowPolicy,
        forgedAuthz,
        forgedEnv,
        opts
      ),
    /mismatch|Malformed/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5Async(
        forgedImg,
        query,
        allowPolicy,
        forgedAuthz,
        forgedEnv,
        { ...opts, verifySignature: async () => true }
      ),
    /mismatch|Malformed/
  );

  // Also reject forged policyRoot alone (keeping real stateRoot).
  const forgedPolicyOnly = {
    ...denyImg,
    commit: {
      ...denyImg.commit,
      policyRoot: knowledgePolicyRootV5(allowPolicy),
    },
  };
  const forgedPolicyAuthz = evaluateKnowledgeQueryPolicyV5(
    forgedPolicyOnly,
    query,
    allowPolicy,
    'alice'
  );
  const forgedPolicyEnv = {
    ...forgedEnv,
    authorizationRoot: forgedPolicyAuthz.authorizationRoot,
  };
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        forgedPolicyOnly,
        query,
        allowPolicy,
        forgedPolicyAuthz,
        forgedPolicyEnv,
        opts
      ),
    /policy root mismatch/
  );
});

test('V5 authority async verification snapshots envelope and delegations against TOCTOU mutation', async () => {
  const { allowPolicy, allowImg } = makeFixture();
  const query = queryKnowledgeImageV5(allowImg, 'FROM chunk SEARCH "alpha"');
  const authz = evaluateKnowledgeQueryPolicyV5(allowImg, query, allowPolicy, 'alice');

  // 1) Mutating away a discontinuous delegation during async verification must still fail.
  const badDelegationEnv = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authz.authorizationRoot,
    issuedAt: 0,
    expiresAt: 200,
    algorithm: 'test-v1',
    delegations: [
      {
        version: 1,
        delegator: 'WRONG_DELEGATOR',
        delegatee: 'WRONG_SUBJECT',
        action: 'query',
        issuedAt: 0,
        expiresAt: 200,
        algorithm: 'test-v1',
        signature: Uint8Array.from([9, 9, 9]),
      },
    ],
    signature: Uint8Array.from([1, 2, 3]),
  };
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5Async(
        allowImg,
        query,
        allowPolicy,
        authz,
        badDelegationEnv,
        {
          now: 100,
          resolveKey: () => Uint8Array.from([7]),
          verifySignature: async () => {
            badDelegationEnv.delegations.length = 0;
            badDelegationEnv.subject = 'evil-admin';
            badDelegationEnv.issuer = 'forged-issuer';
            return true;
          },
        }
      ),
    /discontinuous/
  );

  // 2) Mutating a valid envelope during async verification must not tamper the returned record.
  const validEnv = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authz.authorizationRoot,
    issuedAt: 0,
    expiresAt: 200,
    algorithm: 'test-v1',
    delegations: [
      {
        version: 1,
        delegator: 'root',
        delegatee: 'alice',
        action: 'query',
        issuedAt: 0,
        expiresAt: 200,
        algorithm: 'test-v1',
        signature: Uint8Array.from([4, 5, 6]),
      },
    ],
    signature: Uint8Array.from([1, 2, 3]),
  };
  const expectedRoot = authorityEnvelopeRootV1(validEnv);
  const result = await verifyKnowledgeAuthorityEnvelopeV5Async(
    allowImg,
    query,
    allowPolicy,
    authz,
    validEnv,
    {
      now: 100,
      resolveKey: () => Uint8Array.from([7]),
      verifySignature: async () => {
        validEnv.issuer = 'tampered-issuer';
        validEnv.subject = 'tampered-subject';
        validEnv.authorizationRoot = `sha256-${'0'.repeat(64)}`;
        validEnv.signature[0] ^= 0xff;
        validEnv.delegations.length = 0;
        return true;
      },
    }
  );
  assert.equal(result.valid, true);
  assert.equal(result.envelopeRoot, expectedRoot);
  assert.equal(result.issuer, 'root');
  assert.equal(result.subject, 'alice');
  assert.equal(result.authorizationRoot, authz.authorizationRoot);
  assert.equal(result.delegationDepth, 1);
});

test('V5 authority verification rejects non-hex keyringRoot and null maxDelegationDepth', () => {
  const { allowPolicy, allowImg } = makeFixture();
  const query = queryKnowledgeImageV5(allowImg, 'FROM chunk SEARCH "alpha"');
  const authz = evaluateKnowledgeQueryPolicyV5(allowImg, query, allowPolicy, 'alice');
  const badKeyring = `sha256-${'1z'.repeat(32)}`;
  const env = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authz.authorizationRoot,
    keyringRoot: badKeyring,
    issuedAt: 0,
    expiresAt: 200,
    algorithm: 'test-v1',
    delegations: [],
    signature: Uint8Array.from([1, 2, 3]),
  };
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(allowImg, query, allowPolicy, authz, env, {
        now: 100,
        expectedKeyringRoot: badKeyring,
        resolveKey: () => Uint8Array.from([7]),
        verifySignature: () => true,
      }),
    /Malformed|keyring/
  );

  const cleanEnv = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authz.authorizationRoot,
    issuedAt: 0,
    expiresAt: 200,
    algorithm: 'test-v1',
    delegations: [],
    signature: Uint8Array.from([1, 2, 3]),
  };
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(allowImg, query, allowPolicy, authz, cleanEnv, {
        now: 100,
        maxDelegationDepth: null,
        resolveKey: () => Uint8Array.from([7]),
        verifySignature: () => true,
      }),
    /delegation depth/
  );
});
