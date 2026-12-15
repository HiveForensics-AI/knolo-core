import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorizationResultV5,
} from '../dist/index.js';

test('verifyKnowledgeAuthorizationResultV5 is key-order independent and fails closed on null, extra fields, or inherited properties', () => {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'reader', kind: 'chunk' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('hello'), meta: {} }],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk LIMIT 5');
  const auth = evaluateKnowledgeQueryPolicyV5(image, query, policy, 'reader', 'query');

  // Reordered JSON object keys (including inside hit objects) still verify cleanly.
  const reordered = {
    authorizationRoot: auth.authorizationRoot,
    deniedHits: auth.deniedHits,
    allowedHits: auth.allowedHits.map((h) => ({ kind: h.kind, objectId: h.objectId })),
    decision: auth.decision,
    action: auth.action,
    principal: auth.principal,
    planRoot: auth.planRoot,
    policyRoot: auth.policyRoot,
    stateRoot: auth.stateRoot,
    version: auth.version,
  };
  verifyKnowledgeAuthorizationResultV5(image, query, policy, reordered);

  // Null, array, extra field, and tampered hit fail closed cleanly.
  assert.throws(
    () => verifyKnowledgeAuthorizationResultV5(image, query, policy, null),
    /authorization result root mismatch/i
  );
  assert.throws(
    () => verifyKnowledgeAuthorizationResultV5(image, query, policy, []),
    /authorization result root mismatch/i
  );
  assert.throws(
    () => verifyKnowledgeAuthorizationResultV5(image, query, policy, { ...reordered, extra: true }),
    /authorization result root mismatch/i
  );
  const inherited = Object.create(auth);
  assert.throws(
    () => verifyKnowledgeAuthorizationResultV5(image, query, policy, inherited),
    /principal|authorization/i
  );
});
