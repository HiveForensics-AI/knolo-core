import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  KnowledgeSyncReplayCacheV1,
  acceptKnowledgeExchangeTransferV1,
  createKnowledgeExchangeDecisionV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeExchangeReceiptV1,
  createKnowledgeImageV5,
  decodeKnowledgeExchangeOfferV1,
  describeKnowledgeExchangeArtifactV1,
  exchangeDecisionRootV1,
  exchangeOfferRootV1,
  exchangeReceiptRootV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
  verifyKnowledgeExchangeArtifactV1,
  verifyKnowledgeExchangeDecisionV1,
  verifyKnowledgeExchangeOfferV1,
  verifyKnowledgeExchangeReceiptV1,
} from '../dist/index.js';

async function makeFixture() {
  const sender = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const recipient = await webcrypto.subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify']
  );
  const senderPub = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', sender.publicKey)
  );
  const recipientPub = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', recipient.publicKey)
  );
  const imageBytes = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('exchange-v1-hardening'),
        meta: {},
      },
    ],
  }).bytes;
  const described = describeKnowledgeExchangeArtifactV1(imageBytes);
  const keyringRoot = `sha256-${'c'.repeat(64)}`;
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'agent-a-1',
      keyringRoot,
      nonce: Uint8Array.from([1, 2, 3, 4]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    sender.privateKey,
    webcrypto
  );
  const decision = await signKnowledgeExchangeDecisionWithEd25519(
    createKnowledgeExchangeDecisionV1({
      offer,
      decision: 'accept',
      algorithm: 'Ed25519',
      keyId: 'agent-b-1',
      keyringRoot,
      nonce: Uint8Array.from([5, 6, 7, 8]),
      issuedAt: 110,
      expiresAt: 300,
    }),
    recipient.privateKey,
    webcrypto
  );
  const receipt = await signKnowledgeExchangeReceiptWithEd25519(
    createKnowledgeExchangeReceiptV1({
      offer,
      role: 'recipient',
      decision: 'accept',
      verification: 'verified',
      policy: 'default-allow',
      algorithm: 'Ed25519',
      keyId: 'agent-b-1',
      keyringRoot,
      nonce: Uint8Array.from([9, 10, 11, 12]),
      issuedAt: 120,
      expiresAt: 300,
    }),
    recipient.privateKey,
    webcrypto
  );
  const verifyEd25519 = async (_alg, key, msg, sig) => {
    const imported = await webcrypto.subtle.importKey(
      'raw',
      key,
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    return webcrypto.subtle.verify('Ed25519', imported, sig, msg);
  };
  return {
    senderPub,
    recipientPub,
    imageBytes,
    described,
    keyringRoot,
    offer,
    decision,
    receipt,
    verifyEd25519,
  };
}

function makeDetachedUint8Array() {
  const buf = new ArrayBuffer(16);
  const view = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  return view;
}

test('KIP-0028 exchange verifiers snapshot offers, decisions, receipts, and transfers once to prevent getter TOCTOU bypasses', async () => {
  const fx = await makeFixture();

  // Expired signed offer tries to return expiresAt=1000 during window check and 300 during payload hashing.
  let offerExpiresReads = 0;
  const toctouOffer = { ...fx.offer };
  Object.defineProperty(toctouOffer, 'expiresAt', {
    enumerable: true,
    get() {
      offerExpiresReads += 1;
      return offerExpiresReads === 1 ? 1000 : 300;
    },
  });
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferV1(toctouOffer, {
        now: 500,
        expectedRecipient: 'agent-b',
        expectedKeyringRoot: fx.keyringRoot,
        resolveKey: () => fx.senderPub,
        verifySignature: fx.verifyEd25519,
      }),
    /offer ID mismatch|validity window|signature verification failed/i
  );
  assert.equal(offerExpiresReads, 1);

  // Decision getter TOCTOU on expiresAt reads only once.
  let decisionExpiresReads = 0;
  const toctouDecision = { ...fx.decision };
  Object.defineProperty(toctouDecision, 'expiresAt', {
    enumerable: true,
    get() {
      decisionExpiresReads += 1;
      return decisionExpiresReads === 1 ? 1000 : 300;
    },
  });
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeDecisionV1(fx.offer, toctouDecision, {
        now: 500,
        expectedKeyringRoot: fx.keyringRoot,
        resolveKey: () => fx.recipientPub,
        verifySignature: fx.verifyEd25519,
      }),
    /decision ID mismatch|validity window|signature verification failed/i
  );
  assert.equal(decisionExpiresReads, 1);

  // acceptKnowledgeExchangeTransferV1 snapshots offer and imageBytes before async verifySignature.
  const replayCache = new KnowledgeSyncReplayCacheV1();
  const mutableImage = Uint8Array.from(fx.imageBytes);
  let transferOfferIdReads = 0;
  const toctouTransferOffer = { ...fx.offer };
  Object.defineProperty(toctouTransferOffer, 'offerId', {
    enumerable: true,
    get() {
      transferOfferIdReads += 1;
      return transferOfferIdReads === 1
        ? fx.offer.offerId
        : `sha256-${'f'.repeat(64)}`;
    },
  });
  const accepted = await acceptKnowledgeExchangeTransferV1(
    toctouTransferOffer,
    mutableImage,
    {
      now: 150,
      expectedRecipient: 'agent-b',
      expectedKeyringRoot: fx.keyringRoot,
      replayCache,
      resolveKey: () => fx.senderPub,
      verifySignature: async (alg, key, msg, sig) => {
        mutableImage.fill(0);
        return fx.verifyEd25519(alg, key, msg, sig);
      },
    }
  );
  assert.equal(transferOfferIdReads, 1);
  assert.equal(accepted.stateRoot, fx.described.stateRoot);
  assert.equal(replayCache.has(fx.offer.offerId, 150), true);
});

test('KIP-0028 exchange rejects empty/detached keys, inherited fields, non-string regex coercion, -0 times, bad signatures in roots, and non-binary wire inputs', async () => {
  const fx = await makeFixture();

  // Empty resolved key and detached resolved key must fail closed before verifySignature.
  let verifyCalls = 0;
  for (const badKey of [new Uint8Array(0), makeDetachedUint8Array()]) {
    await assert.rejects(
      () =>
        verifyKnowledgeExchangeOfferV1(fx.offer, {
          now: 150,
          expectedRecipient: 'agent-b',
          expectedKeyringRoot: fx.keyringRoot,
          resolveKey: () => badKey,
          verifySignature: () => {
            verifyCalls += 1;
            return true;
          },
        }),
      /signature verification failed/i
    );
  }
  assert.equal(verifyCalls, 0);

  // Prototype-inherited offer, decision, receipt, or options must fail closed.
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferV1(Object.create(fx.offer), {
        now: 150,
        expectedKeyringRoot: fx.keyringRoot,
        resolveKey: () => fx.senderPub,
        verifySignature: () => true,
      }),
    /Malformed V5 exchange offer/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeDecisionV1(fx.offer, Object.create(fx.decision), {
        now: 150,
        expectedKeyringRoot: fx.keyringRoot,
        resolveKey: () => fx.recipientPub,
        verifySignature: () => true,
      }),
    /Malformed V5 exchange decision/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeReceiptV1(fx.offer, Object.create(fx.receipt), {
        now: 150,
        expectedKeyringRoot: fx.keyringRoot,
        resolveKey: () => fx.recipientPub,
        verifySignature: () => true,
      }),
    /Malformed V5 exchange receipt/i
  );
  await assert.rejects(
    () => verifyKnowledgeExchangeOfferV1(fx.offer, null),
    /options must be an object/i
  );

  // Non-string object coercing via toString() must not pass regex validation.
  assert.throws(
    () =>
      createKnowledgeExchangeOfferV1({
        sender: { toString: () => 'agent-a' },
        recipient: 'agent-b',
        artifactKind: 'knowledge-image',
        sha256: fx.described.sha256,
        stateRoot: fx.described.stateRoot,
        sizeBytes: fx.described.sizeBytes,
        algorithm: 'Ed25519',
        nonce: Uint8Array.from([1, 2]),
        issuedAt: 100,
        expiresAt: 300,
      }),
    /Malformed V5 exchange sender/i
  );
  assert.throws(
    () =>
      createKnowledgeExchangeOfferV1({
        sender: 'agent-a',
        recipient: 'agent-b',
        artifactKind: 'knowledge-image',
        sha256: { toString: () => fx.described.sha256 },
        stateRoot: fx.described.stateRoot,
        sizeBytes: fx.described.sizeBytes,
        algorithm: 'Ed25519',
        nonce: Uint8Array.from([1, 2]),
        issuedAt: 100,
        expiresAt: 300,
      }),
    /Malformed V5 exchange sha256/i
  );

  // -0 timestamps must fail closed on creation and verification.
  assert.throws(
    () =>
      createKnowledgeExchangeOfferV1({
        sender: 'agent-a',
        recipient: 'agent-b',
        artifactKind: 'knowledge-image',
        sha256: fx.described.sha256,
        stateRoot: fx.described.stateRoot,
        sizeBytes: fx.described.sizeBytes,
        algorithm: 'Ed25519',
        nonce: Uint8Array.from([1, 2]),
        issuedAt: -0,
        expiresAt: 300,
      }),
    /window/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferV1(fx.offer, {
        now: -0,
        expectedKeyringRoot: fx.keyringRoot,
        resolveKey: () => fx.senderPub,
        verifySignature: () => true,
      }),
    /validity window/i
  );

  // Root helpers reject non-Uint8Array or detached signatures.
  assert.throws(
    () => exchangeOfferRootV1({ ...fx.offer, signature: 'bad' }),
    /must be signed/i
  );
  assert.throws(
    () => exchangeDecisionRootV1({ ...fx.decision, signature: makeDetachedUint8Array() }),
    /must be signed/i
  );
  assert.throws(
    () => exchangeReceiptRootV1({ ...fx.receipt, signature: makeDetachedUint8Array() }),
    /must be signed/i
  );

  // Decode and artifact helpers reject non-binary or detached inputs.
  for (const badInput of [null, 123, 'abc', {}, makeDetachedUint8Array()]) {
    assert.throws(
      () => decodeKnowledgeExchangeOfferV1(badInput),
      /Malformed V5 exchange wire bytes/i
    );
  }
  assert.throws(
    () => describeKnowledgeExchangeArtifactV1(makeDetachedUint8Array()),
    /artifact bytes are required/i
  );
  assert.throws(
    () => verifyKnowledgeExchangeArtifactV1(fx.offer, makeDetachedUint8Array()),
    /artifact bytes are required/i
  );
});
