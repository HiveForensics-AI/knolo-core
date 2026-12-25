import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
import {
  authorityEnvelopePayloadV1,
  authoritySessionRootV1,
  createKnowledgeImageV5,
  evaluateKnowledgeQueryPolicyV5,
  knowledgePolicyRootV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthoritySessionWithEd25519,
} from '../dist/index.js';

const KEYRING_ROOT = `sha256-${'a'.repeat(64)}`;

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
  const expression = 'FROM chunk SEARCH "alpha" LIMIT 10';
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
  return { pair, publicKey, policy, image, expression, envelope, keyring };
}

test('verifyKnowledgeAuthoritySessionWithEd25519 remounts in-memory images and rejects forged stateRoot/policyRoot before resolveKeyring', async () => {
  const { policy, image, expression, envelope, keyring } = await makeSignedFixture();
  const denyPolicy = { version: 1, default: 'deny', rules: [] };
  const denyImage = createKnowledgeImageV5({
    policy: denyPolicy,
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('alpha'), meta: {} },
    ],
  });

  for (const forgedImage of [
    { ...image, stateRoot: `sha256-${'f'.repeat(64)}` },
    {
      ...denyImage,
      commit: { ...denyImage.commit, policyRoot: knowledgePolicyRootV5(policy) },
    },
  ]) {
    let called = false;
    await assert.rejects(
      () =>
        verifyKnowledgeAuthoritySessionWithEd25519(
          { image: forgedImage, expression, policy, envelope, now: 150 },
          () => {
            called = true;
            return keyring;
          },
          webcrypto
        ),
      /mismatch/i
    );
    assert.equal(called, false);
  }
});

test('verifyKnowledgeAuthoritySessionWithEd25519 snapshots envelope and policy before awaiting resolveKeyring', async () => {
  const { policy, image, expression, envelope, keyring } = await makeSignedFixture();

  const result = await verifyKnowledgeAuthoritySessionWithEd25519(
    { image, expression, policy, envelope, now: 150 },
    async () => {
      // Mutate live envelope and policy while awaiting keyring resolution.
      envelope.keyringRoot = `sha256-${'b'.repeat(64)}`;
      envelope.subject = 'evil-admin';
      envelope.signature[0] ^= 0xff;
      policy.rules.length = 0;
      return keyring;
    },
    webcrypto
  );

  assert.equal(result.keyringRoot, KEYRING_ROOT);
  assert.equal(result.authority.subject, 'alice');
  assert.equal(result.authorization.decision, 'allow');
});

test('verifyKnowledgeAuthoritySessionWithEd25519 validates now, action, expression, non-plain records, and binary buffers upfront', async () => {
  const { policy, image, expression, envelope, keyring } = await makeSignedFixture();

  const badInputs = [
    new Date(),
    new Map(),
    { image, expression, policy, envelope, now: -0 },
    { image, expression, policy, envelope, now: -1 },
    { image, expression, policy, envelope, now: Number.NaN },
    { image, expression, policy, action: 'delete', envelope, now: 150 },
    { image, expression: '   ', policy, envelope, now: 150 },
    { image: null, expression, policy, envelope, now: 150 },
    { image: 1e9, expression, policy, envelope, now: 150 },
  ];

  const detached = new Uint8Array(image.bytes);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  badInputs.push({ image: detached, expression, policy, envelope, now: 150 });

  for (const bad of badInputs) {
    let called = false;
    await assert.rejects(
      () =>
        verifyKnowledgeAuthoritySessionWithEd25519(
          bad,
          () => {
            called = true;
            return keyring;
          },
          webcrypto
        ),
      /authority session/i
    );
    assert.equal(called, false);
  }

  // Non-plain objects fail closed in authoritySessionRootV1 with Error (not TypeError).
  for (const badRootInput of [new Map(), new Date()]) {
    assert.throws(
      () => authoritySessionRootV1(badRootInput),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /authority session/i.test(err.message)
    );
  }

  // Cross-realm Uint8Array and SharedArrayBuffer-backed Uint8Array succeed cleanly.
  const crossU8 = vm.runInNewContext(
    '(src) => { const v = new Uint8Array(src.length); v.set(src); return v; }'
  )(image.bytes);
  const sab = new SharedArrayBuffer(image.bytes.length);
  const sharedU8 = new Uint8Array(sab);
  sharedU8.set(image.bytes);

  for (const binImg of [crossU8, sharedU8]) {
    const res = await verifyKnowledgeAuthoritySessionWithEd25519(
      { image: binImg, expression, policy, envelope, now: 150 },
      () => keyring,
      webcrypto
    );
    assert.equal(res.stateRoot, image.stateRoot);
    assert.equal(res.keyringRoot, KEYRING_ROOT);
  }
});
