import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  knowledgePolicyRootV5,
  mountKnowledgeImageV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorizationResultV5,
} from '../dist/index.js';

const encoder = new TextEncoder();

test('createKnowledgeImageV5 applies explicit options.policy over inherited baseImage policyRoot', () => {
  const basePolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const childPolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'bob' }],
  };

  const base = createKnowledgeImageV5({
    policy: basePolicy,
    objects: [
      { kind: 'chunk', bytes: encoder.encode('alpha document'), meta: {} },
    ],
  });
  assert.equal(base.commit.policyRoot, knowledgePolicyRootV5(basePolicy));

  const child = createKnowledgeImageV5({
    baseImage: base,
    policy: childPolicy,
    objects: [
      { kind: 'chunk', bytes: encoder.encode('beta document'), meta: {} },
    ],
  });

  const expectedChildRoot = knowledgePolicyRootV5(childPolicy);
  assert.notEqual(expectedChildRoot, base.commit.policyRoot);
  assert.equal(child.commit.policyRoot, expectedChildRoot);
  assert.equal(mountKnowledgeImageV5(child.bytes).commit.policyRoot, expectedChildRoot);

  const query = queryKnowledgeImageV5(child, 'FROM chunk SEARCH "beta" LIMIT 10');
  const auth = evaluateKnowledgeQueryPolicyV5(child, query, childPolicy, 'bob');
  assert.equal(auth.decision, 'allow');
  assert.equal(auth.allowedHits.length, 1);
  verifyKnowledgeAuthorizationResultV5(child, query, childPolicy, auth);

  assert.throws(
    () => evaluateKnowledgeQueryPolicyV5(child, query, basePolicy, 'alice'),
    /policy root/i
  );
});

test('createKnowledgeImageV5 inherits baseImage policyRoot when options.policy is omitted', () => {
  const basePolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };

  const base = createKnowledgeImageV5({
    policy: basePolicy,
    objects: [
      { kind: 'chunk', bytes: encoder.encode('alpha document'), meta: {} },
    ],
  });

  const child = createKnowledgeImageV5({
    baseImage: base,
    objects: [
      { kind: 'chunk', bytes: encoder.encode('beta document'), meta: {} },
    ],
  });

  assert.equal(child.commit.policyRoot, base.commit.policyRoot);
  const query = queryKnowledgeImageV5(child, 'FROM chunk SEARCH "beta" LIMIT 10');
  const auth = evaluateKnowledgeQueryPolicyV5(child, query, basePolicy, 'alice');
  assert.equal(auth.decision, 'allow');
  assert.equal(auth.allowedHits.length, 1);
});

test('createKnowledgeImageV5 keeps commitOverrides.policyRoot highest priority', () => {
  const basePolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const childPolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'bob' }],
  };
  const overridePolicy = {
    version: 1,
    default: 'allow',
  };
  const overrideRoot = knowledgePolicyRootV5(overridePolicy);

  const base = createKnowledgeImageV5({
    policy: basePolicy,
    objects: [
      { kind: 'chunk', bytes: encoder.encode('alpha document'), meta: {} },
    ],
  });

  const child = createKnowledgeImageV5({
    baseImage: base,
    policy: childPolicy,
    commitOverrides: { policyRoot: overrideRoot },
    objects: [
      { kind: 'chunk', bytes: encoder.encode('gamma document'), meta: {} },
    ],
  });

  assert.equal(child.commit.policyRoot, overrideRoot);
  const query = queryKnowledgeImageV5(child, 'FROM chunk SEARCH "gamma" LIMIT 10');
  const auth = evaluateKnowledgeQueryPolicyV5(child, query, overridePolicy, 'anyone');
  assert.equal(auth.decision, 'allow');
});
