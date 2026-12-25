import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  knowledgePolicyRootV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorizationResultV5,
} from '../dist/index.js';

test('V5 policy evaluation is root-bound and deny-precedence', () => {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      { effect: 'deny', action: 'query', principal: 'alice', kind: 'claims' },
      { effect: 'allow', action: 'query', principal: 'alice' },
    ],
  };
  const equivalentPolicy = { ...policy, rules: [...policy.rules].reverse() };
  assert.equal(knowledgePolicyRootV5(policy), knowledgePolicyRootV5(equivalentPolicy));
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('alpha chunk'), meta: {} },
      { kind: 'claims', bytes: new TextEncoder().encode('alpha claim'), meta: {} },
    ],
  });
  const query = queryKnowledgeImageV5(image, 'FROM * SEARCH "alpha" LIMIT 10');
  const result = evaluateKnowledgeQueryPolicyV5(image, query, equivalentPolicy, 'alice');
  assert.equal(result.decision, 'partial');
  assert.equal(result.allowedHits.length, 1);
  assert.equal(result.deniedHits.length, 1);
  verifyKnowledgeAuthorizationResultV5(image, query, equivalentPolicy, result);
  assert.equal(evaluateKnowledgeQueryPolicyV5(image, query, equivalentPolicy, 'bob').decision, 'deny');
  assert.throws(() => evaluateKnowledgeQueryPolicyV5(image, query, { version: 1, default: 'allow' }, 'alice'), /policy root/i);
});

test('V5 default-deny policy preserves existing image compatibility', () => {
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('hello'), meta: {} }] });
  const query = queryKnowledgeImageV5(image, 'FROM metadata SEARCH "hello"');
  const result = evaluateKnowledgeQueryPolicyV5(image, query, { version: 1, default: 'deny' }, 'anonymous');
  assert.equal(result.decision, 'deny');
  assert.equal(result.allowedHits.length, 0);
  assert.equal(result.deniedHits.length, 1);
});

test('V5 policy rules apply to an object kind with capital letters', () => {
  const encode = (text) => new TextEncoder().encode(text);
  const decide = (kind, defaultEffect, effect, ruleKind, action) => {
    const policy = {
      version: 1,
      default: defaultEffect,
      rules: [{ effect, action, kind: ruleKind }],
    };
    const image = createKnowledgeImageV5({
      policy,
      objects: [
        { kind, bytes: encode('vault code'), meta: {} },
        { kind: 'chunk', bytes: encode('office hours'), meta: {} },
      ],
    });
    const query = queryKnowledgeImageV5(image, 'FROM *');
    const result = evaluateKnowledgeQueryPolicyV5(
      image,
      query,
      policy,
      'intern',
      action
    );
    verifyKnowledgeAuthorizationResultV5(image, query, policy, result);
    return {
      allowed: result.allowedHits.map((hit) => hit.kind),
      denied: result.deniedHits.map((hit) => hit.kind),
    };
  };
  for (const kind of ['secret', 'Secret', 'HRNote']) {
    for (const ruleKind of [kind, kind.toLowerCase()]) {
      for (const action of ['query', 'read']) {
        assert.deepEqual(decide(kind, 'allow', 'deny', ruleKind, action), {
          allowed: ['chunk'],
          denied: [kind],
        });
        assert.deepEqual(decide(kind, 'deny', 'allow', ruleKind, action), {
          allowed: [kind],
          denied: ['chunk'],
        });
      }
    }
  }
});
