import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  KnowledgeSyncReplayCacheV1,
  acceptKnowledgeExchangeTransferWithEd25519,
  canonicalCbor,
  createKnowledgeExchangeDecisionV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeExchangeReceiptV1,
  createKnowledgeImageV5,
  decodeCanonicalCbor,
  decodeKnowledgeExchangeDecisionV1,
  decodeKnowledgeExchangeOfferV1,
  decodeKnowledgeExchangeReceiptV1,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeDecisionV1,
  encodeKnowledgeExchangeOfferV1,
  encodeKnowledgeExchangeReceiptV1,
  exchangeDecisionPayloadV1,
  exchangeDecisionRootV1,
  exchangeOfferPayloadV1,
  exchangeOfferRootV1,
  exchangeReceiptPayloadV1,
  exchangeReceiptRootV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
  verifyKnowledgeExchangeDecisionV1,
  verifyKnowledgeExchangeDecisionWithEd25519,
  verifyKnowledgeExchangeOfferV1,
  verifyKnowledgeExchangeOfferWithEd25519,
  verifyKnowledgeExchangeReceiptV1,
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
      {
        principal: 'agent-a',
        keyId: 'agent-a-1',
        publicKey: fx.senderPublicKey,
      },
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
  // when the verifier pins keyringRoot (or passes a non-undefined keyringRoot).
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
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferWithEd25519(
        unpinnedOffer,
        { keyringRoot: null, keys: pinnedKeyring.keys },
        150,
        webcrypto,
        'agent-b'
      ),
    /offer keyring root mismatch/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferWithEd25519(
        pinnedOffer,
        unpinnedKeyring,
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

  const malformedKeyCases = [
    {
      label: 'revokedAt=NaN',
      overrides: { revokedAt: Number.NaN },
      expected: /keyring revokedAt is malformed/,
    },
    {
      label: 'revokedAt=Infinity',
      overrides: { revokedAt: Number.POSITIVE_INFINITY },
      expected: /keyring revokedAt is malformed/,
    },
    {
      label: 'revokedAt=-1',
      overrides: { revokedAt: -1 },
      expected: /keyring revokedAt is malformed/,
    },
    {
      label: 'revokedAt=200.5',
      overrides: { revokedAt: 200.5 },
      expected: /keyring revokedAt is malformed/,
    },
    {
      label: 'revokedAt=MAX_SAFE_INTEGER+1',
      overrides: { revokedAt: Number.MAX_SAFE_INTEGER + 1 },
      expected: /keyring revokedAt is malformed/,
    },
    {
      label: 'revokedAt=string',
      overrides: { revokedAt: '999999' },
      expected: /keyring revokedAt is malformed/,
    },
    {
      label: 'revokedAt=null',
      overrides: { revokedAt: null },
      expected: /keyring revokedAt is malformed/,
    },
    {
      label: 'revokedAt=bigint',
      overrides: { revokedAt: 200n },
      expected: /keyring revokedAt is malformed/,
    },
    {
      label: 'notBefore=NaN',
      overrides: { notBefore: Number.NaN },
      expected: /keyring notBefore is malformed/,
    },
    {
      label: 'notBefore=-Infinity',
      overrides: { notBefore: Number.NEGATIVE_INFINITY },
      expected: /keyring notBefore is malformed/,
    },
    {
      label: 'notBefore=-1',
      overrides: { notBefore: -1 },
      expected: /keyring notBefore is malformed/,
    },
    {
      label: 'notBefore=50.5',
      overrides: { notBefore: 50.5 },
      expected: /keyring notBefore is malformed/,
    },
    {
      label: 'notBefore=null',
      overrides: { notBefore: null },
      expected: /keyring notBefore is malformed/,
    },
    {
      label: 'notBefore=bigint',
      overrides: { notBefore: 0n },
      expected: /keyring notBefore is malformed/,
    },
    {
      label: 'notAfter=NaN',
      overrides: { notAfter: Number.NaN },
      expected: /keyring notAfter is malformed/,
    },
    {
      label: 'notAfter=Infinity',
      overrides: { notAfter: Number.POSITIVE_INFINITY },
      expected: /keyring notAfter is malformed/,
    },
    {
      label: 'notAfter=-1',
      overrides: { notAfter: -1 },
      expected: /keyring notAfter is malformed/,
    },
    {
      label: 'notAfter=250.5',
      overrides: { notAfter: 250.5 },
      expected: /keyring notAfter is malformed/,
    },
    {
      label: 'notAfter=string',
      overrides: { notAfter: '999999' },
      expected: /keyring notAfter is malformed/,
    },
    {
      label: 'notAfter=null',
      overrides: { notAfter: null },
      expected: /keyring notAfter is malformed/,
    },
    {
      label: 'notBefore===notAfter',
      overrides: { notBefore: 200, notAfter: 200 },
      expected: /notBefore must be before notAfter/,
    },
    {
      label: 'notBefore>notAfter',
      overrides: { notBefore: 250, notAfter: 200 },
      expected: /notBefore must be before notAfter/,
    },
  ];

  for (const { label, overrides, expected } of malformedKeyCases) {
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
      expected,
      `expected exact rejection for ${label}`
    );
    assert.equal(cache.size, 0);
  }

  // A duplicate (principal, keyId) with a malformed or revoked sibling key must
  // remain ambiguous and fail closed rather than resolving the remaining entry.
  for (const sibling of [
    {
      principal: 'agent-a',
      keyId: 'agent-a-1',
      publicKey: new Uint8Array(16),
    },
    {
      principal: 'agent-a',
      keyId: 'agent-a-1',
      publicKey: fx.senderPublicKey,
      revokedAt: 100,
    },
  ]) {
    const duplicateKeyring = {
      keyringRoot: KEYRING_ROOT,
      keys: [
        {
          principal: 'agent-a',
          keyId: 'agent-a-1',
          publicKey: fx.senderPublicKey,
        },
        sibling,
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
  }

  // An unrelated principal's malformed entry sharing the same keyId must not
  // break verification for the targeted principal.
  const otherPrincipalKeyring = {
    keyringRoot: KEYRING_ROOT,
    keys: [
      {
        principal: 'agent-b',
        keyId: 'agent-a-1',
        publicKey: null,
      },
      {
        principal: 'agent-a',
        keyId: 'agent-a-1',
        publicKey: fx.senderPublicKey,
      },
    ],
  };
  await verifyKnowledgeExchangeOfferWithEd25519(
    offer,
    otherPrincipalKeyring,
    150,
    webcrypto,
    'agent-b'
  );
});

test('KIP-0028 decision and receipt verification enforce expectedRecipient', async () => {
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
      nonce: Uint8Array.from([21, 22, 23, 24]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    fx.sender.privateKey,
    webcrypto
  );
  const decision = await signKnowledgeExchangeDecisionWithEd25519(
    createKnowledgeExchangeDecisionV1({
      offer,
      decision: 'accept',
      algorithm: 'Ed25519',
      keyId: 'agent-b-1',
      keyringRoot: KEYRING_ROOT,
      nonce: Uint8Array.from([25, 26, 27, 28]),
      issuedAt: 120,
      expiresAt: 300,
    }),
    fx.recipient.privateKey,
    webcrypto
  );
  const receipt = await signKnowledgeExchangeReceiptWithEd25519(
    createKnowledgeExchangeReceiptV1({
      offer,
      role: 'recipient',
      decision: 'accept',
      verification: 'verified',
      policy: 'receive',
      algorithm: 'Ed25519',
      keyId: 'agent-b-1',
      keyringRoot: KEYRING_ROOT,
      nonce: Uint8Array.from([29, 30, 31, 32]),
      issuedAt: 130,
      expiresAt: 300,
    }),
    fx.recipient.privateKey,
    webcrypto
  );

  const baseOptions = {
    now: 150,
    expectedKeyringRoot: KEYRING_ROOT,
    resolveKey: () => fx.recipientPublicKey,
    verifySignature: () => true,
  };

  await verifyKnowledgeExchangeDecisionV1(offer, decision, {
    ...baseOptions,
    expectedRecipient: 'agent-b',
  });
  await verifyKnowledgeExchangeReceiptV1(offer, receipt, {
    ...baseOptions,
    expectedRecipient: 'agent-b',
  });

  await assert.rejects(
    () =>
      verifyKnowledgeExchangeDecisionV1(offer, decision, {
        ...baseOptions,
        expectedRecipient: 'agent-c',
      }),
    /recipient mismatch/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeReceiptV1(offer, receipt, {
        ...baseOptions,
        expectedRecipient: 'agent-c',
      }),
    /recipient mismatch/
  );
});

test('KIP-0028 exchange receipt rejects unverified acceptances on creation, payload, verification, and wire decode', async () => {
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
      nonce: Uint8Array.from([33, 34, 35, 36]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    fx.sender.privateKey,
    webcrypto
  );

  const failureCodes = [
    'digest-mismatch',
    'state-root-mismatch',
    'expired',
    'replay',
    'unauthorized-recipient',
    'revoked-key',
    'policy-denied',
    'mount-failed',
    'oversized',
    'interrupted',
  ];

  for (const verification of failureCodes) {
    assert.throws(
      () =>
        createKnowledgeExchangeReceiptV1({
          offer,
          role: 'recipient',
          decision: 'accept',
          verification,
          policy: 'receive',
          algorithm: 'Ed25519',
          keyId: 'agent-b-1',
          keyringRoot: KEYRING_ROOT,
          nonce: Uint8Array.from([37, 38, 39, 40]),
          issuedAt: 120,
          expiresAt: 300,
        }),
      /unverified acceptance/,
      `expected accept + ${verification} to fail`
    );

    // Rejections with non-verified failure codes remain valid.
    const rejectedReceipt = await signKnowledgeExchangeReceiptWithEd25519(
      createKnowledgeExchangeReceiptV1({
        offer,
        role: 'recipient',
        decision: 'reject',
        verification,
        policy: 'denied',
        algorithm: 'Ed25519',
        keyId: 'agent-b-1',
        keyringRoot: KEYRING_ROOT,
        nonce: Uint8Array.from([41, 42, 43, 44]),
        issuedAt: 120,
        expiresAt: 300,
      }),
      fx.recipient.privateKey,
      webcrypto
    );
    assert.equal(rejectedReceipt.decision, 'reject');

    // Mutating a signed rejection into an unverified acceptance must fail closed
    // before signature verification, payload serialization, or wire decode.
    const forgedAccept = { ...rejectedReceipt, decision: 'accept' };
    assert.throws(
      () => exchangeReceiptPayloadV1(forgedAccept),
      /unverified acceptance/
    );
    const wireRecord = decodeCanonicalCbor(
      encodeKnowledgeExchangeReceiptV1(rejectedReceipt)
    );
    wireRecord.decision = 'accept';
    assert.throws(
      () => decodeKnowledgeExchangeReceiptV1(canonicalCbor(wireRecord)),
      /unverified acceptance/
    );
    await assert.rejects(
      () =>
        verifyKnowledgeExchangeReceiptV1(offer, forgedAccept, {
          now: 150,
          expectedKeyringRoot: KEYRING_ROOT,
          resolveKey: () => fx.recipientPublicKey,
          verifySignature: () => true,
        }),
      /unverified acceptance/
    );
  }
});

test('KIP-0028 payload and root helpers verify derived IDs and require signed messages for roots', async () => {
  const fx = await makeExchangeFixture();
  const offerDraft = createKnowledgeExchangeOfferV1({
    sender: 'agent-a',
    recipient: 'agent-b',
    artifactKind: 'knowledge-image',
    sha256: fx.described.sha256,
    stateRoot: fx.described.stateRoot,
    sizeBytes: fx.described.sizeBytes,
    algorithm: 'Ed25519',
    keyId: 'agent-a-1',
    keyringRoot: KEYRING_ROOT,
    nonce: Uint8Array.from([51, 52, 53, 54]),
    issuedAt: 100,
    expiresAt: 300,
  });

  // Unsigned offer draft produces payload, but root requires a signature.
  assert.ok(exchangeOfferPayloadV1(offerDraft).length > 0);
  assert.throws(() => exchangeOfferRootV1(offerDraft), /must be signed/);

  // Forged or mismatched offerId must be rejected before payload signing.
  assert.throws(
    () =>
      exchangeOfferPayloadV1({
        ...offerDraft,
        offerId: `sha256-${'ff'.repeat(32)}`,
      }),
    /offer ID mismatch/
  );
  assert.throws(
    () => exchangeOfferPayloadV1({ ...offerDraft, offerId: '' }),
    /Malformed V5 exchange digest/
  );

  const signedOffer = await signKnowledgeExchangeOfferWithEd25519(
    offerDraft,
    fx.sender.privateKey,
    webcrypto
  );
  assert.match(exchangeOfferRootV1(signedOffer), /^sha256-[0-9a-f]{64}$/);

  const decisionDraft = createKnowledgeExchangeDecisionV1({
    offer: signedOffer,
    decision: 'accept',
    algorithm: 'Ed25519',
    keyId: 'agent-b-1',
    keyringRoot: KEYRING_ROOT,
    nonce: Uint8Array.from([55, 56, 57, 58]),
    issuedAt: 120,
    expiresAt: 300,
  });
  assert.ok(exchangeDecisionPayloadV1(decisionDraft).length > 0);
  assert.throws(() => exchangeDecisionRootV1(decisionDraft), /must be signed/);
  assert.throws(
    () =>
      exchangeDecisionPayloadV1({
        ...decisionDraft,
        decisionId: `sha256-${'ee'.repeat(32)}`,
      }),
    /decision ID mismatch/
  );

  const signedDecision = await signKnowledgeExchangeDecisionWithEd25519(
    decisionDraft,
    fx.recipient.privateKey,
    webcrypto
  );
  assert.match(exchangeDecisionRootV1(signedDecision), /^sha256-[0-9a-f]{64}$/);

  const receiptDraft = createKnowledgeExchangeReceiptV1({
    offer: signedOffer,
    role: 'recipient',
    decision: 'accept',
    verification: 'verified',
    policy: 'receive',
    algorithm: 'Ed25519',
    keyId: 'agent-b-1',
    keyringRoot: KEYRING_ROOT,
    nonce: Uint8Array.from([59, 60, 61, 62]),
    issuedAt: 130,
    expiresAt: 300,
  });
  assert.ok(exchangeReceiptPayloadV1(receiptDraft).length > 0);
  assert.throws(() => exchangeReceiptRootV1(receiptDraft), /must be signed/);
  assert.throws(
    () =>
      exchangeReceiptPayloadV1({
        ...receiptDraft,
        receiptId: `sha256-${'dd'.repeat(32)}`,
      }),
    /receipt ID mismatch/
  );

  const signedReceipt = await signKnowledgeExchangeReceiptWithEd25519(
    receiptDraft,
    fx.recipient.privateKey,
    webcrypto
  );
  assert.match(exchangeReceiptRootV1(signedReceipt), /^sha256-[0-9a-f]{64}$/);
});

test('KIP-0028 exchange validators reject non-string type-coerced fields, non-objects, -0 timestamps, and bad wire inputs', async () => {
  const fx = await makeExchangeFixture();
  const baseDraft = {
    sender: 'agent-a',
    recipient: 'agent-b',
    artifactKind: 'knowledge-image',
    sha256: fx.described.sha256,
    stateRoot: fx.described.stateRoot,
    sizeBytes: fx.described.sizeBytes,
    algorithm: 'Ed25519',
    keyId: 'agent-a-1',
    keyringRoot: KEYRING_ROOT,
    nonce: Uint8Array.from([63, 64, 65, 66]),
    issuedAt: 100,
    expiresAt: 300,
  };

  // Extra fields on the draft must not leak into the returned offer.
  const created = createKnowledgeExchangeOfferV1({
    ...baseDraft,
    unexpected: 'ignored',
  });
  assert.equal(Object.hasOwn(created, 'unexpected'), false);

  // Non-string values that RegExp.prototype.test() would coerce to strings must fail closed.
  for (const [label, overrides, expected] of [
    ['sender=number', { sender: 12345 }, /Malformed V5 exchange sender/],
    ['recipient=boolean', { recipient: true }, /Malformed V5 exchange recipient/],
    ['algorithm=number', { algorithm: 99 }, /Malformed V5 exchange algorithm/],
    ['namespace=number', { namespace: 42 }, /Malformed V5 exchange namespace/],
    ['keyId=number', { keyId: 7 }, /Malformed V5 exchange keyId/],
    ['issuedAt=-0', { issuedAt: -0 }, /Invalid V5 exchange message window/],
    ['issuedAt=-1', { issuedAt: -1 }, /Invalid V5 exchange message window/],
  ]) {
    assert.throws(
      () => createKnowledgeExchangeOfferV1({ ...baseDraft, ...overrides }),
      expected,
      `expected rejection for ${label}`
    );
  }

  // Non-string policy must also fail closed instead of coercing to "0".
  const signedOffer = await signKnowledgeExchangeOfferWithEd25519(
    created,
    fx.sender.privateKey,
    webcrypto
  );
  assert.throws(
    () =>
      createKnowledgeExchangeReceiptV1({
        offer: signedOffer,
        role: 'recipient',
        decision: 'accept',
        verification: 'verified',
        policy: 0,
        algorithm: 'Ed25519',
        keyId: 'agent-b-1',
        keyringRoot: KEYRING_ROOT,
        nonce: Uint8Array.from([67, 68, 69, 70]),
        issuedAt: 120,
        expiresAt: 300,
      }),
    /Malformed V5 exchange policy/
  );

  // Null / non-object messages fail with clean validation errors instead of TypeError.
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferV1(null, {
        now: 150,
        resolveKey: () => fx.senderPublicKey,
        verifySignature: () => true,
      }),
    /Malformed V5 exchange offer/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeDecisionV1(signedOffer, null, {
        now: 150,
        resolveKey: () => fx.recipientPublicKey,
        verifySignature: () => true,
      }),
    /Malformed V5 exchange decision/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeReceiptV1(signedOffer, null, {
        now: 150,
        resolveKey: () => fx.recipientPublicKey,
        verifySignature: () => true,
      }),
    /Malformed V5 exchange receipt/
  );

  // Negative-zero `now` must fail closed during time validation.
  const zeroOffer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      ...baseDraft,
      issuedAt: 0,
      expiresAt: 300,
    }),
    fx.sender.privateKey,
    webcrypto
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferV1(zeroOffer, {
        now: -0,
        expectedKeyringRoot: KEYRING_ROOT,
        resolveKey: () => fx.senderPublicKey,
        verifySignature: () => true,
      }),
    /validity window/
  );

  // Wire decoders reject non-buffer inputs instead of allocating empty/zeroed Uint8Arrays.
  for (const badInput of [null, undefined, 16, 'not-bytes', {}]) {
    assert.throws(
      () => decodeKnowledgeExchangeOfferV1(badInput),
      /Malformed V5 exchange wire bytes/
    );
    assert.throws(
      () => decodeKnowledgeExchangeDecisionV1(badInput),
      /Malformed V5 exchange wire bytes/
    );
    assert.throws(
      () => decodeKnowledgeExchangeReceiptV1(badInput),
      /Malformed V5 exchange wire bytes/
    );
  }
});
