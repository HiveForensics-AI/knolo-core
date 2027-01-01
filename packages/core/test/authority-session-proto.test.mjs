import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  authorityEnvelopePayloadV1,
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthoritySessionWithEd25519,
} from '../dist/index.js';

const KEYRING_ROOT = `sha256-${'a'.repeat(64)}`;

async function signSessionForExpression(image, policy, expression) {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const publicKey = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', pair.publicKey)
  );
  const expectedQuery = queryKnowledgeImageV5(image, expression);
  const authorizationRoot = evaluateKnowledgeQueryPolicyV5(
    image,
    expectedQuery,
    policy,
    'alice'
  ).authorizationRoot;
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot,
    keyringRoot: KEYRING_ROOT,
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
    keyringRoot: KEYRING_ROOT,
    keys: [{ principal: 'root', keyId: 'root-2026', publicKey, notBefore: 0 }],
  };
  return { expectedQuery, envelope, keyring };
}

test('verifyKnowledgeAuthoritySessionWithEd25519 preserves own __proto__ keys in plan expressions without prototype mutation', async () => {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('alpha-1'), meta: {} },
      { kind: 'chunk', bytes: new TextEncoder().encode('alpha-2'), meta: {} },
    ],
  });

  const expression = JSON.parse(
    '{"version":1,"source":"knowledge-image-v5","kind":"chunk","filters":[],"search":null,"limit":10,"__proto__":{"orderBy":{"field":"id","direction":"desc"},"polluted":true}}'
  );
  const { expectedQuery, envelope, keyring } = await signSessionForExpression(
    image,
    policy,
    expression
  );

  const result = await verifyKnowledgeAuthoritySessionWithEd25519(
    { image, expression, policy, envelope, now: 150 },
    () => keyring,
    webcrypto
  );

  assert.equal(result.query.planRoot, expectedQuery.planRoot);
  assert.equal(result.query.resultRoot, expectedQuery.resultRoot);
  assert.deepEqual(result.query.hits, expectedQuery.hits);
  assert.equal(Object.getPrototypeOf(result.query.plan), Object.prototype);
  assert.equal(
    Object.prototype.hasOwnProperty.call(result.query.plan, '__proto__'),
    true
  );
  assert.equal(result.query.plan.polluted, undefined);
  assert.equal(result.query.plan.orderBy, undefined);

  const nullProtoFilter = Object.assign(Object.create(null), {
    field: 'kind',
    op: '=',
    value: 'chunk',
  });
  Object.defineProperty(nullProtoFilter, '__proto__', {
    value: { polluted: true },
    enumerable: true,
    writable: true,
    configurable: true,
  });
  const nullProtoPlan = Object.assign(Object.create(null), {
    version: 1,
    source: 'knowledge-image-v5',
    kind: null,
    filters: [nullProtoFilter],
    search: null,
    limit: 10,
  });
  Object.defineProperty(nullProtoPlan, '__proto__', {
    value: { polluted: true },
    enumerable: true,
    writable: true,
    configurable: true,
  });

  const nullProtoFixture = await signSessionForExpression(
    image,
    policy,
    nullProtoPlan
  );
  const nullProtoResult = await verifyKnowledgeAuthoritySessionWithEd25519(
    {
      image,
      expression: nullProtoPlan,
      policy,
      envelope: nullProtoFixture.envelope,
      now: 150,
    },
    () => nullProtoFixture.keyring,
    webcrypto
  );

  assert.equal(Object.getPrototypeOf(nullProtoResult.query.plan), null);
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      nullProtoResult.query.plan,
      '__proto__'
    ),
    true
  );
  assert.equal(nullProtoResult.query.plan.polluted, undefined);
  assert.equal(
    Object.getPrototypeOf(nullProtoResult.query.plan.filters[0]),
    null
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      nullProtoResult.query.plan.filters[0],
      '__proto__'
    ),
    true
  );
  assert.equal(nullProtoResult.query.plan.filters[0].polluted, undefined);
  assert.equal(
    nullProtoResult.query.planRoot,
    nullProtoFixture.expectedQuery.planRoot
  );
});
