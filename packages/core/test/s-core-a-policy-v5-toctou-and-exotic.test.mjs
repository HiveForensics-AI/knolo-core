import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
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
    rules: [
      { effect: 'deny', action: 'query', principal: 'alice', kind: 'claims' },
      { effect: 'allow', action: 'query', principal: 'alice' },
    ],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('alpha chunk'), meta: {} },
      { kind: 'claims', bytes: new TextEncoder().encode('alpha claim'), meta: {} },
    ],
  });
  const query = queryKnowledgeImageV5(image, 'FROM * SEARCH "alpha" LIMIT 10');
  return { policy, image, query };
}

test('evaluateKnowledgeQueryPolicyV5 snapshots policy and queryResult once against getter TOCTOU', () => {
  const { policy, image, query } = makeFixture();

  let defaultReads = 0;
  let rulesReads = 0;
  const toctouPolicy = {
    version: 1,
    get default() {
      defaultReads += 1;
      return defaultReads === 1 ? 'deny' : 'allow';
    },
    get rules() {
      rulesReads += 1;
      return rulesReads === 1 ? policy.rules : [];
    },
  };
  const result = evaluateKnowledgeQueryPolicyV5(image, query, toctouPolicy, 'bob');
  assert.equal(defaultReads, 1);
  assert.equal(rulesReads, 1);
  assert.equal(result.decision, 'deny');

  let hitsReads = 0;
  const toctouQuery = {
    ...query,
    get hits() {
      hitsReads += 1;
      return hitsReads === 1
        ? query.hits
        : query.hits.map((h) => ({ ...h, kind: 'chunk' }));
    },
  };
  const qResult = evaluateKnowledgeQueryPolicyV5(image, toctouQuery, policy, 'alice');
  assert.equal(hitsReads, 1);
  assert.equal(qResult.decision, 'partial');
  assert.equal(qResult.deniedHits.length, 1);
});

test('evaluateKnowledgeQueryPolicyV5 rejects whitespace principals, exotic built-ins, sparse/mutating rules, and spoofed image objects', () => {
  const { policy, image, query } = makeFixture();

  assert.throws(() => evaluateKnowledgeQueryPolicyV5(image, query, policy, '   '), /principal/i);

  const strippedError = Object.assign(new Error('x'), policy);
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), policy);
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, { value: 'Object', configurable: true });
  const argsObj = Object.assign((function () { return arguments; })(), policy);
  const weakRefObj = Object.assign(new WeakRef({}), policy);
  Object.setPrototypeOf(weakRefObj, null);
  const dateObj = Object.assign(new Date(), policy);
  Object.setPrototypeOf(dateObj, null);

  for (const exotic of [strippedError, tagSpoofedError, argsObj, weakRefObj, dateObj]) {
    assert.throws(() => evaluateKnowledgeQueryPolicyV5(image, query, exotic, 'alice'), /malformed/i);
  }

  const sparseRules = [policy.rules[0], , policy.rules[1]];
  assert.throws(
    () => evaluateKnowledgeQueryPolicyV5(image, query, { ...policy, rules: sparseRules }, 'alice'),
    /malformed/i,
  );

  const mutatingRules = [policy.rules[0], policy.rules[1]];
  Object.defineProperty(mutatingRules, 0, {
    enumerable: true,
    get() {
      mutatingRules.length = 1;
      return policy.rules[0];
    },
  });
  assert.throws(
    () => evaluateKnowledgeQueryPolicyV5(image, query, { ...policy, rules: mutatingRules }, 'alice'),
    /malformed/i,
  );

  const spoofedImage = Object.create({ stateRoot: image.stateRoot, objects: image.objects });
  assert.throws(() => evaluateKnowledgeQueryPolicyV5(spoofedImage, query, policy, 'alice'));

  const crossRealmPolicy = vm.runInNewContext(`(${JSON.stringify(policy)})`);
  const crossResult = evaluateKnowledgeQueryPolicyV5(image, query, crossRealmPolicy, 'alice');
  assert.equal(crossResult.decision, 'partial');
});

test('verifyKnowledgeAuthorizationResultV5 blocks toJSON spoofing, single-reads result, accepts key-reordered valid results, and rejects undefined extra keys', () => {
  const { policy, image, query } = makeFixture();
  const valid = evaluateKnowledgeQueryPolicyV5(image, query, policy, 'alice');

  const reordered = {
    authorizationRoot: valid.authorizationRoot,
    deniedHits: valid.deniedHits,
    allowedHits: valid.allowedHits,
    decision: valid.decision,
    action: valid.action,
    principal: valid.principal,
    planRoot: valid.planRoot,
    policyRoot: valid.policyRoot,
    stateRoot: valid.stateRoot,
    version: valid.version,
  };
  assert.doesNotThrow(() => verifyKnowledgeAuthorizationResultV5(image, query, policy, reordered));

  const toJsonSpoof = {
    principal: 'alice',
    action: 'query',
    toJSON() {
      return valid;
    },
  };
  assert.throws(() => verifyKnowledgeAuthorizationResultV5(image, query, policy, toJsonSpoof), /malformed/i);

  const extraUndefined = { ...valid, extra: undefined };
  assert.throws(() => verifyKnowledgeAuthorizationResultV5(image, query, policy, extraUndefined), /malformed/i);

  let principalReads = 0;
  const toctouResult = {
    ...valid,
    get principal() {
      principalReads += 1;
      return principalReads === 1 ? 'alice' : 'bob';
    },
  };
  verifyKnowledgeAuthorizationResultV5(image, query, policy, toctouResult);
  assert.equal(principalReads, 1);

  const strippedResultError = Object.assign(new Error('x'), valid);
  Object.setPrototypeOf(strippedResultError, null);
  assert.throws(() => verifyKnowledgeAuthorizationResultV5(image, query, policy, strippedResultError), /malformed/i);
});
