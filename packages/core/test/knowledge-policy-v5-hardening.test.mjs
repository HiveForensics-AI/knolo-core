import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorizationResultV5,
} from '../dist/index.js';

function makeFixture() {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ action: 'query', effect: 'allow', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('policy hardening fixture'),
        meta: { title: 'Doc 1' },
      },
    ],
  });
  const queryResult = queryKnowledgeImageV5(
    image,
    'FROM * SEARCH "hardening" LIMIT 5'
  );
  const authResult = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'alice',
    'query'
  );
  return { policy, image, queryResult, authResult };
}

test('knowledge_policy_v5 blocks queryResult.hits and result.principal getter TOCTOU and rejects whitespace-only principals', () => {
  const { policy, image, queryResult, authResult } = makeFixture();

  // Whitespace-only principal must fail closed.
  assert.throws(
    () =>
      evaluateKnowledgeQueryPolicyV5(
        image,
        queryResult,
        policy,
        '   ',
        'query'
      ),
    /principal must be non-empty/i
  );

  // queryResult.hits getter must be read only once (cannot return real hits during verify and forged hits during authorize).
  let hitsReads = 0;
  const toctouQuery = { ...queryResult };
  Object.defineProperty(toctouQuery, 'hits', {
    enumerable: true,
    get() {
      hitsReads += 1;
      return hitsReads === 1 ? queryResult.hits : [];
    },
  });
  const evaluated = evaluateKnowledgeQueryPolicyV5(
    image,
    toctouQuery,
    policy,
    'alice',
    'query'
  );
  assert.equal(hitsReads, 1);
  assert.equal(evaluated.allowedHits.length, queryResult.hits.length);

  // result.principal getter must be read only once during verification.
  let principalReads = 0;
  const toctouResult = { ...authResult };
  Object.defineProperty(toctouResult, 'principal', {
    enumerable: true,
    get() {
      principalReads += 1;
      return principalReads === 1 ? 'alice' : 'mallory';
    },
  });
  verifyKnowledgeAuthorizationResultV5(
    image,
    queryResult,
    policy,
    toctouResult
  );
  assert.equal(principalReads, 1);
});

test('verifyKnowledgeAuthorizationResultV5 uses canonical CBOR comparison, rejects extra undefined fields, and rejects stripped WeakRef/arguments', () => {
  const { policy, image, queryResult, authResult } = makeFixture();

  // Reordered keys in a valid authorization result must verify cleanly via canonical CBOR.
  const reordered = {
    authorizationRoot: authResult.authorizationRoot,
    deniedHits: authResult.deniedHits,
    allowedHits: authResult.allowedHits,
    decision: authResult.decision,
    action: authResult.action,
    principal: authResult.principal,
    planRoot: authResult.planRoot,
    policyRoot: authResult.policyRoot,
    stateRoot: authResult.stateRoot,
    version: authResult.version,
  };
  verifyKnowledgeAuthorizationResultV5(image, queryResult, policy, reordered);

  // Extra undefined properties (previously silently dropped by JSON.stringify) must fail closed.
  assert.throws(
    () =>
      verifyKnowledgeAuthorizationResultV5(image, queryResult, policy, {
        ...authResult,
        forged: undefined,
      }),
    /Malformed V5 authorization result/i
  );

  // Stripped WeakRef and arguments must fail closed as exotic objects.
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    authResult
  );
  assert.throws(
    () =>
      verifyKnowledgeAuthorizationResultV5(
        image,
        queryResult,
        policy,
        strippedWeakRef
      ),
    /Malformed V5 authorization result/i
  );

  const argsObj = Object.assign(
    (function () {
      return arguments;
    })(),
    policy
  );
  assert.throws(
    () =>
      evaluateKnowledgeQueryPolicyV5(
        image,
        queryResult,
        argsObj,
        'alice',
        'query'
      ),
    /Malformed V5 knowledge policy/i
  );

  // snapshotPlainTree must not prematurely reject finite -0 in queryResult.plan;
  // delegation reaches verifyKnowledgeQueryResultV5 rather than failing as "Malformed V5 query result."
  const negZeroQueryResult = {
    ...queryResult,
    plan: {
      ...queryResult.plan,
      filters: [{ field: 'meta.score', op: '=', value: -0 }],
    },
  };
  assert.throws(
    () =>
      evaluateKnowledgeQueryPolicyV5(
        image,
        negZeroQueryResult,
        policy,
        'alice',
        'query'
      ),
    (err) =>
      err instanceof Error && !/Malformed V5 query result/i.test(err.message)
  );
});

test('an undefined field in a query result counts as missing, as in verifyKnowledgeQueryResultV5', () => {
  const { policy, image, queryResult, authResult } = makeFixture();
  const withUndefined = {
    ...queryResult,
    hits: queryResult.hits.map((hit) => ({
      ...hit,
      joinedObjectIds: undefined,
    })),
  };
  assert.deepEqual(
    evaluateKnowledgeQueryPolicyV5(image, withUndefined, policy, 'alice'),
    authResult
  );
  assert.doesNotThrow(() =>
    verifyKnowledgeAuthorizationResultV5(
      image,
      withUndefined,
      policy,
      authResult
    )
  );
  // Any other extra field still fails.
  const withExtra = {
    ...queryResult,
    hits: queryResult.hits.map((hit) => ({ ...hit, extra: 1 })),
  };
  assert.throws(
    () => evaluateKnowledgeQueryPolicyV5(image, withExtra, policy, 'alice'),
    /V5 query result root mismatch/
  );
});
