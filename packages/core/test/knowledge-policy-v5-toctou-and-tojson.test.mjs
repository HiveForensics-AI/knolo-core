import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorizationResultV5,
} from '../dist/index.js';

test('knowledge_policy_v5 snapshots policy once, blocks toJSON spoofing, and rejects forged image objects', () => {
  const realPolicy = {
    version: 1,
    default: 'deny',
    rules: [{ action: 'query', effect: 'allow', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy: realPolicy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('hello secret policy world'),
        meta: { title: 'Doc 1' },
      },
    ],
  });
  const queryResult = queryKnowledgeImageV5(
    image,
    'FROM * SEARCH "secret" LIMIT 5'
  );
  const validAuth = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    realPolicy,
    'alice',
    'query'
  );
  assert.equal(validAuth.decision, 'allow');

  // 1. Policy getter TOCTOU: policy.default must only be read once during snapshot,
  // not once for knowledgePolicyRootV5 and a second time during authorizeHit.
  let defaultReads = 0;
  const toctouPolicy = {
    version: 1,
    rules: [],
  };
  Object.defineProperty(toctouPolicy, 'default', {
    enumerable: true,
    get() {
      defaultReads += 1;
      return defaultReads === 1 ? 'deny' : 'allow';
    },
  });
  const denyImage = createKnowledgeImageV5({
    policy: { version: 1, default: 'deny', rules: [] },
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('hello secret policy world'),
        meta: { title: 'Doc 1' },
      },
    ],
  });
  const denyQuery = queryKnowledgeImageV5(
    denyImage,
    'FROM * SEARCH "secret" LIMIT 5'
  );
  const res = evaluateKnowledgeQueryPolicyV5(
    denyImage,
    denyQuery,
    toctouPolicy,
    'bob',
    'query'
  );
  assert.equal(defaultReads, 1);
  assert.equal(res.decision, 'deny');

  // 2. toJSON spoofing on result must be rejected by verifyKnowledgeAuthorizationResultV5
  const spoofedResult = {
    principal: 'alice',
    action: 'query',
    decision: 'deny',
    allowedHits: [],
    toJSON() {
      return validAuth;
    },
  };
  assert.throws(
    () =>
      verifyKnowledgeAuthorizationResultV5(
        image,
        queryResult,
        realPolicy,
        spoofedResult
      ),
    /Malformed V5 authorization result/i
  );

  // 3. Binary input with attached stateRoot/objects must not fool isKnowledgeImage
  const bytesWithExtra = new Uint8Array(image.bytes);
  bytesWithExtra.stateRoot = image.stateRoot;
  bytesWithExtra.objects = image.objects;
  const verifiedFromBytes = evaluateKnowledgeQueryPolicyV5(
    bytesWithExtra,
    queryResult,
    realPolicy,
    'alice',
    'query'
  );
  assert.equal(
    verifiedFromBytes.authorizationRoot,
    validAuth.authorizationRoot
  );
});
