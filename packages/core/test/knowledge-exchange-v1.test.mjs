import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  KnowledgeSyncReplayCacheV1,
  acceptKnowledgeExchangeTransferWithEd25519,
  claimKnowledgeExchangeReplayV1,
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

test('KIP-0028 exchange verifiers require strict boolean true from verifySignature', async () => {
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
      nonce: Uint8Array.from([25, 26, 27, 28]),
      issuedAt: 110,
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
      policy: 'default-allow',
      algorithm: 'Ed25519',
      keyId: 'agent-b-1',
      nonce: Uint8Array.from([29, 30, 31, 32]),
      issuedAt: 120,
      expiresAt: 300,
    }),
    fx.recipient.privateKey,
    webcrypto
  );

  for (const verifySignature of [
    async () => 'false',
    async () => 1,
    async () => ({}),
    () => 'true',
  ]) {
    await assert.rejects(
      () =>
        verifyKnowledgeExchangeOfferV1(offer, {
          now: 150,
          expectedRecipient: 'agent-b',
          resolveKey: () => fx.senderPublicKey,
          verifySignature,
        }),
      /signature verification failed/
    );
    await assert.rejects(
      () =>
        verifyKnowledgeExchangeDecisionV1(offer, decision, {
          now: 150,
          resolveKey: () => fx.recipientPublicKey,
          verifySignature,
        }),
      /signature verification failed/
    );
    await assert.rejects(
      () =>
        verifyKnowledgeExchangeReceiptV1(offer, receipt, {
          now: 150,
          resolveKey: () => fx.recipientPublicKey,
          verifySignature,
        }),
      /signature verification failed/
    );
  }

  // Strict boolean true still passes for offer, decision, and receipt.
  await verifyKnowledgeExchangeOfferV1(offer, {
    now: 150,
    expectedRecipient: 'agent-b',
    resolveKey: () => fx.senderPublicKey,
    verifySignature: async () => true,
  });
  await verifyKnowledgeExchangeDecisionV1(offer, decision, {
    now: 150,
    resolveKey: () => fx.recipientPublicKey,
    verifySignature: async () => true,
  });
  await verifyKnowledgeExchangeReceiptV1(offer, receipt, {
    now: 150,
    resolveKey: () => fx.recipientPublicKey,
    verifySignature: () => true,
  });
});

test('KIP-0028 replay claim reports a full or failing replay cache as such, not as a replay', () => {
  const first = `sha256-${'1'.repeat(64)}`;
  const second = `sha256-${'2'.repeat(64)}`;
  const cache = new KnowledgeSyncReplayCacheV1({ maxEntries: 1 });
  claimKnowledgeExchangeReplayV1(cache, first, 300, 150);
  assert.throws(() => claimKnowledgeExchangeReplayV1(cache, first, 300, 150), {
    message: 'V5 exchange replay detected.',
  });
  assert.throws(() => claimKnowledgeExchangeReplayV1(cache, second, 300, 150), {
    message: 'V5 exchange replay cache capacity exhausted.',
  });
  // The first entry has expired, so there is room again.
  claimKnowledgeExchangeReplayV1(cache, second, 400, 300);

  // A host that cannot save the replay file gets the file error.
  const unsaved = new KnowledgeSyncReplayCacheV1({
    onChange: () => {
      throw new Error("ENOSPC: no space left on device, open 'replay.cbor'");
    },
  });
  assert.throws(
    () => claimKnowledgeExchangeReplayV1(unsaved, first, 300, 150),
    /ENOSPC/
  );
});

test('KIP-0028 exchange verifiers call resolveKey and verifySignature on their own options', async () => {
  const fx = await makeExchangeFixture();
  const offer = createKnowledgeExchangeOfferV1({
    sender: 'agent-a',
    recipient: 'agent-b',
    artifactKind: 'knowledge-image',
    sha256: fx.described.sha256,
    stateRoot: fx.described.stateRoot,
    sizeBytes: fx.described.sizeBytes,
    algorithm: 'test',
    nonce: Uint8Array.from([41, 42, 43, 44]),
    issuedAt: 100,
    expiresAt: 300,
  });
  offer.signature = Uint8Array.from([1]);
  const host = {
    now: 150,
    expectedRecipient: 'agent-b',
    keys: new Map([['agent-a', Uint8Array.from([1])]]),
    verified: 0,
    resolveKey(principal) {
      return this.keys.get(principal);
    },
    async verifySignature(_algorithm, key, _message, signature) {
      this.verified += 1;
      return key[0] === signature[0];
    },
  };
  await verifyKnowledgeExchangeOfferV1(offer, host);
  assert.equal(host.verified, 1);
});
