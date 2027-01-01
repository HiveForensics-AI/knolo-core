import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  knowledgePolicyRootV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorityEnvelopeV5,
  verifyKnowledgeAuthorityEnvelopeV5Async,
  verifyKnowledgeAuthoritySessionWithEd25519,
} from '../dist/index.js';

const objects = ['chunk', 'claims'].map((kind) => ({
  kind,
  bytes: new TextEncoder().encode('refund note'),
  meta: {},
}));
const allow = { effect: 'allow', action: 'query' };
const deny = { effect: 'deny', action: 'query' };
const intended = {
  version: 1,
  default: 'deny',
  rules: [{ ...allow, principal: 'alice', kind: 'chunk' }],
};

function decision(image, policy, kind, principal) {
  const query = queryKnowledgeImageV5(image, `FROM ${kind} SEARCH "refund"`);
  return evaluateKnowledgeQueryPolicyV5(image, query, policy, principal)
    .decision;
}

test('a misspelled field in a V5 policy does not widen access', () => {
  const image = createKnowledgeImageV5({ policy: intended, objects });
  assert.equal(decision(image, intended, 'chunk', 'alice'), 'allow');
  assert.equal(decision(image, intended, 'chunk', 'mallory'), 'deny');
  assert.equal(decision(image, intended, 'claims', 'alice'), 'deny');

  const rule = (fields) => ({
    version: 1,
    default: 'deny',
    rules: [{ ...allow, principal: 'alice' }, fields],
  });
  for (const [policy, message] of [
    [
      rule({ ...allow, principle: 'alice', kind: 'chunk' }),
      /^Error: Unknown field "principle" in a V5 policy rule\. Known fields: effect, action, principal, kind\.$/,
    ],
    [
      rule({ ...allow, Principal: 'alice', kind: 'chunk' }),
      /Unknown field "Principal" in a V5 policy rule/,
    ],
    [
      rule({ ...allow, principal: 'alice', kinds: ['chunk'] }),
      /Unknown field "kinds" in a V5 policy rule/,
    ],
    [
      { version: 1, default: 'allow', rule: [{ ...deny, principal: 'bob' }] },
      /^Error: Unknown field "rule" in a V5 policy\. Known fields: version, default, rules\.$/,
    ],
  ]) {
    assert.throws(() => knowledgePolicyRootV5(policy), message);
    assert.throws(() => createKnowledgeImageV5({ policy, objects }), message);
    assert.throws(() => decision(image, policy, 'chunk', 'mallory'), message);
  }
});

test('an authority session rejects a misspelled policy field', async () => {
  // Without the check, the misspelled rule has the policy root of this image.
  const everyone = { version: 1, default: 'deny', rules: [allow] };
  const image = createKnowledgeImageV5({ policy: everyone, objects });
  const session = (policy) =>
    verifyKnowledgeAuthoritySessionWithEd25519(
      {
        image,
        expression: 'FROM chunk SEARCH "refund"',
        policy,
        envelope: {
          version: 1,
          issuer: 'root',
          subject: 'alice',
          authorizationRoot: knowledgePolicyRootV5(everyone),
          keyringRoot: knowledgePolicyRootV5(everyone),
          issuedAt: 100,
          expiresAt: 300,
          algorithm: 'Ed25519',
          delegations: [],
          signature: new Uint8Array(64),
        },
        now: 150,
      },
      () => assert.fail('the keyring must not be read'),
      webcrypto
    );
  await assert.rejects(
    session({ ...everyone, rules: [{ ...allow, principle: 'alice' }] }),
    /Unknown field "principle" in a V5 policy rule/
  );
  await assert.rejects(
    session({ ...everyone, role: 'reader' }),
    /Unknown field "role" in a V5 policy/
  );
});

test('an authority envelope rejects a misspelled policy field', async () => {
  const everyone = { version: 1, default: 'deny', rules: [allow] };
  const image = createKnowledgeImageV5({ policy: everyone, objects });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "refund"');
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    everyone,
    'mallory'
  );
  const keyringRoot = knowledgePolicyRootV5(everyone);
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'mallory',
    authorizationRoot: authorization.authorizationRoot,
    keyringRoot,
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'test',
    delegations: [],
    signature: new Uint8Array(64),
  };
  const options = {
    now: 150,
    expectedKeyringRoot: keyringRoot,
    resolveKey: () => new Uint8Array([1]),
    verifySignature: () => true,
  };
  const verify = (check, policy) =>
    check(image, query, policy, authorization, envelope, options);
  assert.equal(
    verify(verifyKnowledgeAuthorityEnvelopeV5, everyone).valid,
    true
  );
  for (const [policy, message] of [
    [
      { ...everyone, rules: [{ ...allow, principle: 'alice' }] },
      /Unknown field "principle" in a V5 policy rule/,
    ],
    [{ ...everyone, rule: [] }, /Unknown field "rule" in a V5 policy/],
  ]) {
    assert.throws(
      () => verify(verifyKnowledgeAuthorityEnvelopeV5, policy),
      message
    );
    await assert.rejects(
      verify(verifyKnowledgeAuthorityEnvelopeV5Async, policy),
      message
    );
  }
});

test('the policy root of a valid policy does not change', () => {
  assert.equal(
    knowledgePolicyRootV5(intended),
    'sha256-15444d6128806060302e72e132f96c77500e9117f4a193e36b02735360401b1d'
  );
  assert.equal(
    knowledgePolicyRootV5({ version: 1, default: 'deny' }),
    'sha256-92a33041498984ee8303a0862158a6624776418fd5b854fb293d66e63febee9f'
  );
  // An optional field that is present but undefined still counts as absent.
  assert.equal(
    knowledgePolicyRootV5({
      ...intended,
      rules: [{ ...allow, principal: undefined, kind: undefined }],
    }),
    knowledgePolicyRootV5({ ...intended, rules: [allow] })
  );
});
