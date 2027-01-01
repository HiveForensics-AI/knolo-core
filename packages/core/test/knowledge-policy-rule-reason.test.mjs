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

const allow = { effect: 'allow', action: 'query' };
const policy = (...rules) => ({ version: 1, default: 'deny', rules });
const good = policy(allow, { ...allow, principal: 'alice', kind: 'chunk' });
const objects = [
  { kind: 'chunk', bytes: new TextEncoder().encode('refund note'), meta: {} },
];
const image = createKnowledgeImageV5({ policy: good, objects });
const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "refund"');
const authorization = evaluateKnowledgeQueryPolicyV5(
  image,
  query,
  good,
  'alice'
);
const envelope = {
  version: 1,
  issuer: 'root',
  subject: 'alice',
  authorizationRoot: authorization.authorizationRoot,
  issuedAt: 100,
  expiresAt: 300,
  algorithm: 'Ed25519',
  delegations: [],
  signature: new Uint8Array(64),
};

const cases = [
  [{ ...good, version: '1' }, 'version must be the number 1.'],
  [{ version: 1, rules: [allow] }, 'default must be "allow" or "deny".'],
  [
    policy(allow, 'allow'),
    'rules[1] must be an object with effect and action.',
  ],
  [policy(null), 'rules[0] must be an object with effect and action.'],
  [{ ...good, rules: allow }, 'rules must be an array.'],
  [
    policy(allow, { effect: 'Allow', action: 'read' }),
    'rules[1].effect must be "allow" or "deny".',
  ],
  [
    policy(allow, allow, { effect: 'allow', action: ['query', 'read'] }),
    'rules[2].action must be "query" or "read", with one rule for each.',
  ],
  [
    policy({ ...allow, principal: null }),
    'rules[0].principal must be a non-empty string. Leave it out for a rule about every principal.',
  ],
  [
    policy(allow, { ...allow, kind: ['chunk'] }),
    'rules[1].kind must be a non-empty string. Leave it out for a rule about every kind.',
  ],
  [
    JSON.stringify(good),
    'The policy is a string: parse JSON text with JSON.parse() first.',
  ],
];

test('every check of a V5 policy says which rule and field is wrong', async () => {
  for (const [bad, reason] of cases) {
    const names = (error) => {
      assert.match(
        error.message,
        /^(Unsupported|Invalid|Malformed) V5 [a-z ]*policy[a-z ]*\. /
      );
      assert.ok(error.message.endsWith(`. ${reason}`), error.message);
      return true;
    };
    assert.throws(() => knowledgePolicyRootV5(bad), names);
    assert.throws(
      () => createKnowledgeImageV5({ policy: bad, objects }),
      names
    );
    assert.throws(
      () => evaluateKnowledgeQueryPolicyV5(image, query, bad, 'alice'),
      names
    );
    assert.throws(
      () =>
        verifyKnowledgeAuthorityEnvelopeV5(
          image,
          query,
          bad,
          authorization,
          envelope,
          {
            now: 150,
            resolveKey: () => assert.fail('no key is needed'),
            verifySignature: () => assert.fail('no signature is checked'),
          }
        ),
      names
    );
    await assert.rejects(
      verifyKnowledgeAuthorityEnvelopeV5Async(
        image,
        query,
        bad,
        authorization,
        envelope,
        {
          now: 150,
          resolveKey: () => assert.fail('no key is needed'),
          verifySignature: () => assert.fail('no signature is checked'),
        }
      ),
      names
    );
    await assert.rejects(
      verifyKnowledgeAuthoritySessionWithEd25519(
        {
          image,
          expression: 'FROM chunk SEARCH "refund"',
          policy: bad,
          envelope: { ...envelope, keyringRoot: knowledgePolicyRootV5(good) },
          now: 150,
        },
        () => assert.fail('the keyring must not be read'),
        webcrypto
      ),
      names
    );
  }
});

test('other errors pass unchanged, and good policies keep their root', () => {
  const thrown = new Error('Invalid V5 policy from a getter');
  const getter = {
    ...good,
    get default() {
      throw thrown;
    },
  };
  assert.throws(
    () => knowledgePolicyRootV5(getter),
    (error) => error === thrown
  );
  // The policy is read again for the reason, and then nothing is wrong.
  let reads = 0;
  const changing = {
    ...good,
    get version() {
      reads += 1;
      return reads === 1 ? 2 : 1;
    },
  };
  assert.throws(() => knowledgePolicyRootV5(changing), {
    message: 'Unsupported V5 policy.',
  });
  assert.throws(
    () => evaluateKnowledgeQueryPolicyV5(image, query, policy(allow), 'alice'),
    { message: 'V5 policy root does not match the committed image.' }
  );
  assert.equal(
    knowledgePolicyRootV5(good),
    'sha256-af62c7453bec69f8c2b0e82bffcae6a7cffae600c504caa10e892653768fcf60'
  );
  // null is no rules for the root, but the other checks refuse it.
  const noRules = { ...good, rules: null };
  assert.equal(
    knowledgePolicyRootV5(noRules),
    knowledgePolicyRootV5({ version: 1, default: 'deny' })
  );
  assert.throws(
    () => evaluateKnowledgeQueryPolicyV5(image, query, noRules, 'alice'),
    { message: 'Malformed V5 knowledge policy. rules must be an array.' }
  );
  // Any iterable of rules has always worked here.
  assert.equal(
    knowledgePolicyRootV5({ ...good, rules: new Set(good.rules) }),
    knowledgePolicyRootV5(good)
  );
});
