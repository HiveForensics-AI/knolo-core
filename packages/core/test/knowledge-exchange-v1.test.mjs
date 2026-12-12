import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  KnowledgeSyncReplayCacheV1,
  acceptKnowledgeExchangeTransferWithEd25519,
  createKnowledgeExchangeDecisionV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeExchangeReceiptV1,
  createKnowledgeImageV5,
  decodeKnowledgeExchangeDecisionV1,
  decodeKnowledgeExchangeOfferV1,
  decodeKnowledgeExchangeReceiptV1,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeDecisionV1,
  encodeKnowledgeExchangeOfferV1,
  encodeKnowledgeExchangeReceiptV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
  verifyKnowledgeExchangeDecisionWithEd25519,
  verifyKnowledgeExchangeOfferWithEd25519,
  verifyKnowledgeExchangeReceiptWithEd25519,
} from '../dist/index.js';
import { runExchangeConformance } from '../../../conformance/exchange/v1/run.mjs';

const KEYRING_ROOT = `sha256-${'ab'.repeat(32)}`;

async function makeExchangeFixture() {
  const sender = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const recipient = await webcrypto.subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify']
  );
  const senderPublicKey = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', sender.publicKey)
  );
  const recipientPublicKey = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', recipient.publicKey)
  );
  const imageBytes = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('exchange-security'),
        meta: {},
      },
    ],
  }).bytes;
  const described = describeKnowledgeExchangeArtifactV1(imageBytes);
  return {
    sender,
    recipient,
    senderPublicKey,
    recipientPublicKey,
    imageBytes,
    described,
  };
}

test('KIP-0028 exchange offer conformance', async () => {
  await runExchangeConformance();
});

test('KIP-0028 exchange verification fails closed when expectedKeyringRoot is set and message omits keyringRoot', async () => {
  const fx = await makeExchangeFixture();
  const pinnedKeyring = {
    keyringRoot: KEYRING_ROOT,
    keys: [
      { principal: 'agent-a', keyId: 'agent-a-1', publicKey: fx.senderPublicKey },
      {
        principal: 'agent-b',
        keyId: 'agent-b-1',
        publicKey: fx.recipientPublicKey,
      },
    ],
  };
  const unpinnedKeyring = { keys: pinnedKeyring.keys };

  const unpinnedOffer = decodeKnowledgeExchangeOfferV1(
    encodeKnowledgeExchangeOfferV1(
      await signKnowledgeExchangeOfferWithEd25519(
        createKnowledgeExchangeOfferV1({
          sender: 'agent-a',
          recipient: 'agent-b',
          artifactKind: 'knowledge-image',
          sha256: fx.described.sha256,
          stateRoot: fx.described.stateRoot,
          sizeBytes: fx.described.sizeBytes,
          algorithm: 'Ed25519',
          keyId: 'agent-a-1',
          nonce: Uint8Array.from([1, 2, 3, 4]),
          issuedAt: 100,
          expiresAt: 300,
        }),
        fx.sender.privateKey,
        webcrypto
      )
    )
  );
  const pinnedOffer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: fx.described.sha256,
      stateRoot: fx.described.stateRoot,
      sizeBytes: fx.described.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'agent-a-1',
      keyringRoot: KEYRING_ROOT,
      nonce: Uint8Array.from([5, 6, 7, 8]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    fx.sender.privateKey,
    webcrypto
  );

  // Unpinned offer verifies against an unpinned keyring, but must fail closed
  // when the verifier pins keyringRoot.
  await verifyKnowledgeExchangeOfferWithEd25519(
    unpinnedOffer,
    unpinnedKeyring,
    150,
    webcrypto,
    'agent-b'
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferWithEd25519(
        unpinnedOffer,
        pinnedKeyring,
        150,
        webcrypto,
        'agent-b'
      ),
    /offer keyring root mismatch/
  );

  const cache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferWithEd25519(
        unpinnedOffer,
        fx.imageBytes,
        pinnedKeyring,
        cache,
        150,
        webcrypto,
        'agent-b'
      ),
    /offer keyring root mismatch/
  );
  assert.equal(cache.size, 0);

  const unpinnedDecision = decodeKnowledgeExchangeDecisionV1(
    encodeKnowledgeExchangeDecisionV1(
      await signKnowledgeExchangeDecisionWithEd25519(
        createKnowledgeExchangeDecisionV1({
          offer: pinnedOffer,
          decision: 'accept',
          algorithm: 'Ed25519',
          keyId: 'agent-b-1',
          nonce: Uint8Array.from([9, 9, 9, 9]),
          issuedAt: 120,
          expiresAt: 300,
        }),
        fx.recipient.privateKey,
        webcrypto
      )
    )
  );
  await verifyKnowledgeExchangeDecisionWithEd25519(
    pinnedOffer,
    unpinnedDecision,
    unpinnedKeyring,
    150,
    webcrypto
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeDecisionWithEd25519(
        pinnedOffer,
        unpinnedDecision,
        pinnedKeyring,
        150,
        webcrypto
      ),
    /decision keyring root mismatch/
  );

  const unpinnedReceipt = decodeKnowledgeExchangeReceiptV1(
    encodeKnowledgeExchangeReceiptV1(
      await signKnowledgeExchangeReceiptWithEd25519(
        createKnowledgeExchangeReceiptV1({
          offer: pinnedOffer,
          role: 'recipient',
          decision: 'accept',
          verification: 'verified',
          policy: 'receive',
          algorithm: 'Ed25519',
          keyId: 'agent-b-1',
          nonce: Uint8Array.from([10, 10, 10, 10]),
          issuedAt: 130,
          expiresAt: 300,
        }),
        fx.recipient.privateKey,
        webcrypto
      )
    )
  );
  await verifyKnowledgeExchangeReceiptWithEd25519(
    pinnedOffer,
    unpinnedReceipt,
    unpinnedKeyring,
    150,
    webcrypto
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeReceiptWithEd25519(
        pinnedOffer,
        unpinnedReceipt,
        pinnedKeyring,
        150,
        webcrypto
      ),
    /receipt keyring root mismatch/
  );
});

test('KIP-0028 Ed25519 exchange verifier rejects malformed key timestamps, inverted windows, and shadowed duplicate keyIds', async () => {
  const fx = await makeExchangeFixture();
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: fx.described.sha256,
      stateRoot: fx.described.stateRoot,
      sizeBytes: fx.described.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'agent-a-1',
      keyringRoot: KEYRING_ROOT,
      nonce: Uint8Array.from([11, 12, 13, 14]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    fx.sender.privateKey,
    webcrypto
  );

  // Valid bounded window still succeeds.
  const validKeyring = {
    keyringRoot: KEYRING_ROOT,
    keys: [
      {
        principal: 'agent-a',
        keyId: 'agent-a-1',
        publicKey: fx.senderPublicKey,
        notBefore: 100,
        notAfter: 300,
        revokedAt: 250,
      },
    ],
  };
  await verifyKnowledgeExchangeOfferWithEd25519(
    offer,
    validKeyring,
    150,
    webcrypto,
    'agent-b'
  );

  const malformedKeyEntries = [
    { revokedAt: Number.NaN },
    { revokedAt: Number.POSITIVE_INFINITY },
    { revokedAt: -1 },
    { revokedAt: 200.5 },
    { notBefore: Number.NaN },
    { notBefore: Number.NEGATIVE_INFINITY },
    { notBefore: -1 },
    { notBefore: 50.5 },
    { notAfter: Number.NaN },
    { notAfter: Number.POSITIVE_INFINITY },
    { notAfter: -1 },
    { notAfter: 250.5 },
    { notBefore: 200, notAfter: 200 },
    { notBefore: 250, notAfter: 200 },
    { revokedAt: '999999' },
    { notAfter: '999999' },
  ];

  for (const overrides of malformedKeyEntries) {
    const badKeyring = {
      keyringRoot: KEYRING_ROOT,
      keys: [
        {
          principal: 'agent-a',
          keyId: 'agent-a-1',
          publicKey: fx.senderPublicKey,
          ...overrides,
        },
      ],
    };
    const cache = new KnowledgeSyncReplayCacheV1();
    await assert.rejects(
      () =>
        acceptKnowledgeExchangeTransferWithEd25519(
          offer,
          fx.imageBytes,
          badKeyring,
          cache,
          150,
          webcrypto,
          'agent-b'
        ),
      /keyring|validity window|malformed/i,
      `expected rejection for key overrides ${JSON.stringify(overrides)}`
    );
    assert.equal(cache.size, 0);
  }

  // A duplicate (principal, keyId) with a malformed sibling key must remain
  // ambiguous and fail closed rather than resolving the remaining entry.
  const duplicateKeyring = {
    keyringRoot: KEYRING_ROOT,
    keys: [
      {
        principal: 'agent-a',
        keyId: 'agent-a-1',
        publicKey: fx.senderPublicKey,
      },
      {
        principal: 'agent-a',
        keyId: 'agent-a-1',
        publicKey: new Uint8Array(16),
      },
    ],
  };
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferWithEd25519(
        offer,
        duplicateKeyring,
        150,
        webcrypto,
        'agent-b'
      ),
    /signature verification failed/
  );
});
