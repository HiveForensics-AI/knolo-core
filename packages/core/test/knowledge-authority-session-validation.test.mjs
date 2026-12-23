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

const DIGEST_A = 'sha256-' + 'a'.repeat(64);
const DIGEST_B = 'sha256-' + 'b'.repeat(64);
const DIGEST_C = 'sha256-' + 'c'.repeat(64);
const DIGEST_D = 'sha256-' + 'd'.repeat(64);
const DIGEST_E = 'sha256-' + 'e'.repeat(64);
const NON_HEX_DIGEST = 'sha256-' + '0z'.repeat(32);

test('authoritySessionRootV1 validates own strict digests and rejects keyringRoot: null collisions', () => {
  const valid = {
    stateRoot: DIGEST_A,
    planRoot: DIGEST_B,
    resultRoot: DIGEST_C,
    authorizationRoot: DIGEST_D,
    envelopeRoot: DIGEST_E,
  };
  assert.match(authoritySessionRootV1(valid), /^sha256-[0-9a-f]{64}$/);
  assert.match(
    authoritySessionRootV1({ ...valid, keyringRoot: DIGEST_A }),
    /^sha256-[0-9a-f]{64}$/
  );

  // keyringRoot: null must not collide with an omitted keyringRoot.
  assert.throws(
    () => authoritySessionRootV1({ ...valid, keyringRoot: null }),
    /authority session/i
  );
  // Prototype-only or malformed digests must fail closed.
  assert.throws(
    () => authoritySessionRootV1(Object.create(valid)),
    /authority session/i
  );
  assert.throws(
    () => authoritySessionRootV1({ ...valid, stateRoot: NON_HEX_DIGEST }),
    /authority session/i
  );
  assert.throws(
    () => authoritySessionRootV1(null),
    (err) => err instanceof Error && !(err instanceof TypeError)
  );
});

test('verifyKnowledgeAuthoritySessionWithEd25519 rejects action: null, malformed keyringRoot, and inherited input fields', async () => {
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
  const expression = 'FROM chunk SEARCH "alpha" LIMIT 10';
  const query = queryKnowledgeImageV5(image, expression);
  const authorizationRoot = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  ).authorizationRoot;

  const signEnvelope = async (keyringRoot) => {
    const env = {
      version: 1,
      issuer: 'root',
      subject: 'alice',
      authorizationRoot,
      keyringRoot,
      issuedAt: 100,
      expiresAt: 300,
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      delegations: [],
      signature: new Uint8Array(),
    };
    env.signature = new Uint8Array(
      await webcrypto.subtle.sign(
        { name: 'Ed25519' },
        pair.privateKey,
        authorityEnvelopePayloadV1(env)
      )
    );
    return env;
  };

  const validEnvelope = await signEnvelope(DIGEST_A);
  const resolveKeyring = (root) => ({
    keyringRoot: root,
    keys: [{ principal: 'root', keyId: 'root-2026', publicKey, notBefore: 0 }],
  });

  // action: null must not coerce to 'query'.
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        {
          image,
          expression,
          policy,
          action: null,
          envelope: validEnvelope,
          now: 150,
        },
        resolveKeyring,
        webcrypto
      ),
    /action|authority session/i
  );

  // Non-hex envelope.keyringRoot must fail closed before invoking resolveKeyring.
  const badKeyringEnvelope = await signEnvelope(NON_HEX_DIGEST);
  let called = false;
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        {
          image,
          expression,
          policy,
          envelope: badKeyringEnvelope,
          now: 150,
        },
        (root) => {
          called = true;
          return resolveKeyring(root);
        },
        webcrypto
      ),
    /keyring root|authority session/i
  );
  assert.equal(called, false);

  // Prototype-inherited session input must fail closed.
  const inheritedInput = Object.create({
    image,
    expression,
    policy,
    envelope: validEnvelope,
    now: 150,
  });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthoritySessionWithEd25519(
        inheritedInput,
        resolveKeyring,
        webcrypto
      ),
    /authority session/i
  );
});
