import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  authorityEnvelopePayloadV1,
  authoritySessionRootV1,
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthoritySessionWithEd25519,
} from '../dist/index.js';

const DIGEST_A = `sha256-${'a'.repeat(64)}`;
const DIGEST_B = `sha256-${'b'.repeat(64)}`;
const DIGEST_C = `sha256-${'c'.repeat(64)}`;
const DIGEST_D = `sha256-${'d'.repeat(64)}`;
const DIGEST_E = `sha256-${'e'.repeat(64)}`;

async function makeSignedFixture() {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const publicKey = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', pair.publicKey)
  );
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('alpha'), meta: {} },
    ],
  });
  const expression = {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 10,
  };
  const query = queryKnowledgeImageV5(image, expression);
  const authorizationRoot = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  ).authorizationRoot;
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot,
    keyringRoot: DIGEST_A,
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    delegations: [],
    signature: new Uint8Array(),
  };
  envelope.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      authorityEnvelopePayloadV1(envelope)
    )
  );
  const keyring = {
    keyringRoot: DIGEST_A,
    keys: [{ principal: 'root', keyId: 'root-2026', publicKey, notBefore: 0 }],
  };
  return { policy, image, expression, query, envelope, keyring };
}

function makeDescriptorOnlyProxy(target, mismatchValues = {}) {
  const descriptorReads = new Map();
  let getTrapCalls = 0;
  const proxy = new Proxy(target, {
    getOwnPropertyDescriptor(t, prop) {
      descriptorReads.set(prop, (descriptorReads.get(prop) ?? 0) + 1);
      return Reflect.getOwnPropertyDescriptor(t, prop);
    },
    get(t, prop, receiver) {
      getTrapCalls += 1;
      if (Object.prototype.hasOwnProperty.call(mismatchValues, prop)) {
        return mismatchValues[prop];
      }
      return Reflect.get(t, prop, receiver);
    },
  });
  return { proxy, descriptorReads, getGetTrapCalls: () => getTrapCalls };
}

test('authoritySessionRootV1 snapshots Proxy descriptors in a single pass without invoking get traps on data properties', () => {
  const base = {
    stateRoot: DIGEST_A,
    planRoot: DIGEST_B,
    resultRoot: DIGEST_C,
    authorizationRoot: DIGEST_D,
    envelopeRoot: DIGEST_E,
    keyringRoot: DIGEST_A,
  };
  const expected = authoritySessionRootV1(base);

  const { proxy, descriptorReads, getGetTrapCalls } = makeDescriptorOnlyProxy(
    base,
    {
      stateRoot: DIGEST_B,
      keyringRoot: null,
    }
  );
  assert.equal(authoritySessionRootV1(proxy), expected);
  assert.equal(getGetTrapCalls(), 0);
  for (const key of Object.keys(base)) {
    assert.equal(descriptorReads.get(key), 1);
  }
});

test('authoritySessionRootV1 preserves receiver this on getters and wraps throwing descriptor/getter traps', () => {
  const base = {
    stateRoot: DIGEST_A,
    planRoot: DIGEST_B,
    resultRoot: DIGEST_C,
    authorizationRoot: DIGEST_D,
    envelopeRoot: DIGEST_E,
  };
  let observedThis;
  let reads = 0;
  Object.defineProperty(base, 'keyringRoot', {
    enumerable: true,
    get() {
      reads += 1;
      observedThis = this;
      return DIGEST_A;
    },
  });
  const digest = authoritySessionRootV1(base);
  assert.match(digest, /^sha256-[0-9a-f]{64}$/);
  assert.equal(reads, 1);
  assert.equal(observedThis, base);

  const throwingDescProxy = new Proxy(base, {
    getOwnPropertyDescriptor(t, prop) {
      if (prop === 'planRoot') throw new TypeError('descriptor trap failed');
      return Reflect.getOwnPropertyDescriptor(t, prop);
    },
  });
  assert.throws(
    () => authoritySessionRootV1(throwingDescProxy),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 authority session root input/i.test(err.message)
  );

  const throwingGetter = { ...base };
  Object.defineProperty(throwingGetter, 'keyringRoot', {
    enumerable: true,
    get() {
      throw new TypeError('getter failed');
    },
  });
  assert.throws(
    () => authoritySessionRootV1(throwingGetter),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 authority session keyringRoot/i.test(err.message)
  );
});

test('verifyKnowledgeAuthoritySessionWithEd25519 reads input, image, policy, envelope, and expression via single-pass descriptors', async () => {
  const { policy, image, expression, query, envelope, keyring } =
    await makeSignedFixture();

  const imageCommitProxy = makeDescriptorOnlyProxy(image.commit, {
    policyRoot: DIGEST_B,
  });
  const imageProxy = makeDescriptorOnlyProxy(
    { ...image, commit: imageCommitProxy.proxy },
    { stateRoot: DIGEST_B }
  );
  const ruleProxy = makeDescriptorOnlyProxy(policy.rules[0], {
    effect: 'deny',
  });
  const policyProxy = makeDescriptorOnlyProxy(
    { ...policy, rules: [ruleProxy.proxy] },
    { default: 'allow' }
  );
  const envelopeProxy = makeDescriptorOnlyProxy(envelope, {
    subject: 'mallory',
    keyringRoot: DIGEST_B,
  });
  const expressionProxy = makeDescriptorOnlyProxy(expression, {
    limit: 1,
    kind: 'wrong',
  });
  const inputProxy = makeDescriptorOnlyProxy(
    {
      image: imageProxy.proxy,
      expression: expressionProxy.proxy,
      policy: policyProxy.proxy,
      action: 'query',
      envelope: envelopeProxy.proxy,
      now: 150,
    },
    { action: 'read', now: -1 }
  );

  const result = await verifyKnowledgeAuthoritySessionWithEd25519(
    inputProxy.proxy,
    () => keyring,
    webcrypto
  );

  assert.equal(result.query.planRoot, query.planRoot);
  assert.equal(result.query.resultRoot, query.resultRoot);
  assert.equal(result.authorization.decision, 'allow');
  assert.equal(inputProxy.getGetTrapCalls(), 0);
  assert.equal(imageProxy.getGetTrapCalls(), 0);
  assert.equal(imageCommitProxy.getGetTrapCalls(), 0);
  assert.equal(policyProxy.getGetTrapCalls(), 0);
  assert.equal(ruleProxy.getGetTrapCalls(), 0);
  assert.equal(envelopeProxy.getGetTrapCalls(), 0);
  assert.equal(expressionProxy.getGetTrapCalls(), 0);
  for (const key of Object.keys(expression)) {
    assert.equal(expressionProxy.descriptorReads.get(key), 1);
  }
});

test('verifyKnowledgeAuthoritySessionWithEd25519 snapshots expression data descriptors before invoking earlier getters', async () => {
  const { policy, image, expression, query, envelope, keyring } =
    await makeSignedFixture();

  const mutatingPlan = {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 10,
  };
  Object.defineProperty(mutatingPlan, 'kind', {
    enumerable: true,
    configurable: true,
    get() {
      mutatingPlan.limit = 1;
      mutatingPlan.search = 'tampered';
      return 'chunk';
    },
  });

  const result = await verifyKnowledgeAuthoritySessionWithEd25519(
    { image, expression: mutatingPlan, policy, envelope, now: 150 },
    () => keyring,
    webcrypto
  );
  assert.equal(result.query.planRoot, query.planRoot);
  assert.equal(result.query.plan.limit, expression.limit);
  assert.equal(result.query.plan.search, null);
});

test('verifyKnowledgeAuthoritySessionWithEd25519 wraps throwing Proxy descriptor and ownKeys traps into session errors', async () => {
  const { policy, image, expression, envelope, keyring } =
    await makeSignedFixture();

  const throwingOwnKeys = new Proxy(expression, {
    ownKeys() {
      throw new TypeError('ownKeys boom');
    },
  });
  let called = false;
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        { image, expression: throwingOwnKeys, policy, envelope, now: 150 },
        () => {
          called = true;
          return keyring;
        },
        webcrypto
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Malformed V5 authority session expression/i.test(err.message)
  );
  assert.equal(called, false);
});
