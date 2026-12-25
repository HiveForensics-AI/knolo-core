import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorityEnvelopeV5,
  verifyKnowledgeAuthorityEnvelopeV5Async,
} from '../dist/index.js';

function makeEnvAndOpts(authorization, subject = 'alice') {
  const envelope = {
    version: 1,
    issuer: 'root',
    subject,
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
  return { envelope, options };
}

test('verifyKnowledgeAuthorityEnvelopeV5 snapshots policy once to block rules getter TOCTOU', async () => {
  const denyPolicy = { version: 1, default: 'deny', rules: [] };
  const allowPolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy: denyPolicy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('secret'), meta: {} },
    ],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "secret"');

  // Craft a forged authorization claiming alice is allowed on this deny-all image.
  let setupReads = 0;
  const setupGetterPolicy = { version: 1, default: 'deny' };
  Object.defineProperty(setupGetterPolicy, 'rules', {
    enumerable: true,
    configurable: true,
    get() {
      setupReads += 1;
      return setupReads === 1 ? [] : allowPolicy.rules;
    },
  });
  const forgedAuth = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    setupGetterPolicy,
    'alice'
  );
  assert.equal(forgedAuth.decision, 'allow');
  const { envelope, options } = makeEnvAndOpts(forgedAuth);

  let rulesReads = 0;
  const getterPolicy = { version: 1, default: 'deny' };
  Object.defineProperty(getterPolicy, 'rules', {
    enumerable: true,
    configurable: true,
    get() {
      rulesReads += 1;
      return rulesReads === 1 ? [] : allowPolicy.rules;
    },
  });

  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        query,
        getterPolicy,
        forgedAuth,
        envelope,
        options
      ),
    /authorization result root mismatch/i
  );
  assert.equal(rulesReads, 1);

  rulesReads = 0;
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5Async(
        image,
        query,
        getterPolicy,
        forgedAuth,
        envelope,
        { ...options, verifySignature: async () => true }
      ),
    /authorization result root mismatch/i
  );
  assert.equal(rulesReads, 1);
});

test('verifyKnowledgeAuthorityEnvelopeV5 snapshots queryResult once to block hits getter TOCTOU', async () => {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      { effect: 'allow', action: 'query', principal: 'alice', kind: 'chunk' },
    ],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('shared'), meta: {} },
      { kind: 'claims', bytes: new TextEncoder().encode('shared'), meta: {} },
    ],
  });
  const realQuery = queryKnowledgeImageV5(image, 'FROM * SEARCH "shared"');
  const chunkOnlyQuery = queryKnowledgeImageV5(
    image,
    'FROM chunk SEARCH "shared"'
  );
  const chunkOnlyAuth = evaluateKnowledgeQueryPolicyV5(
    image,
    chunkOnlyQuery,
    policy,
    'alice'
  );
  // Authorization claims allow with the real query's planRoot, hoping hits switches on 2nd read.
  const forgedAuth = {
    ...chunkOnlyAuth,
    planRoot: realQuery.planRoot,
  };
  const { envelope, options } = makeEnvAndOpts(forgedAuth);

  let hitsReads = 0;
  const getterQuery = { ...realQuery };
  Object.defineProperty(getterQuery, 'hits', {
    enumerable: true,
    configurable: true,
    get() {
      hitsReads += 1;
      return hitsReads === 1 ? realQuery.hits : chunkOnlyQuery.hits;
    },
  });

  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        getterQuery,
        policy,
        forgedAuth,
        envelope,
        options
      ),
    /authorization result root mismatch/i
  );
  assert.equal(hitsReads, 1);

  hitsReads = 0;
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5Async(
        image,
        getterQuery,
        policy,
        forgedAuth,
        envelope,
        { ...options, verifySignature: async () => true }
      ),
    /authorization result root mismatch/i
  );
  assert.equal(hitsReads, 1);
});

test('verifyKnowledgeAuthorityEnvelopeV5 rejects inherited/malformed policy or queryResult and preserves valid null-prototype inputs', async () => {
  const policy = { version: 1, default: 'allow' };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('alpha'), meta: {} },
    ],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const auth = evaluateKnowledgeQueryPolicyV5(image, query, policy, 'alice');
  const { envelope, options } = makeEnvAndOpts(auth);

  // Prototype-inherited policy and queryResult must fail closed.
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        query,
        Object.create(policy),
        auth,
        envelope,
        options
      ),
    /Malformed V5 authority policy/i
  );
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        Object.create(query),
        policy,
        auth,
        envelope,
        options
      ),
    /Malformed V5 query result/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5Async(
        image,
        query,
        { ...policy, rules: new Array(1) },
        auth,
        envelope,
        { ...options, verifySignature: async () => true }
      ),
    /Malformed V5 authority policy/i
  );

  // Extra own __proto__ key in authorization must not be dropped into prototype.
  const protoAuth = JSON.parse(
    JSON.stringify({ ...auth, __proto__: undefined })
  );
  Object.defineProperty(protoAuth, '__proto__', {
    value: { extra: true },
    enumerable: true,
    writable: true,
    configurable: true,
  });
  assert.throws(
    () =>
      verifyKnowledgeAuthorityEnvelopeV5(
        image,
        query,
        policy,
        protoAuth,
        envelope,
        options
      ),
    /authorization result root mismatch/i
  );

  // Valid null-prototype policy and queryResult succeed cleanly.
  const nullPolicy = Object.assign(Object.create(null), policy);
  const nullQuery = Object.assign(Object.create(null), query);
  const verified = verifyKnowledgeAuthorityEnvelopeV5(
    image,
    nullQuery,
    nullPolicy,
    auth,
    envelope,
    options
  );
  assert.equal(verified.valid, true);
});
