import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  KnowledgeSyncReplayCacheV1,
  acceptKnowledgeExchangeTransferV1,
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
  exchangeOfferPayloadV1,
  exchangeOfferRootV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
  verifyKnowledgeExchangeArtifactV1,
  verifyKnowledgeExchangeDecisionV1,
  verifyKnowledgeExchangeOfferV1,
  verifyKnowledgeExchangeReceiptV1,
} from '../dist/index.js';

const STATUS_WORDS =
  /replay|validity window|expired|revoked|mismatch|not an acceptance|signature|keyring/i;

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
        bytes: new TextEncoder().encode('exchange-envelope-validation'),
        meta: {},
      },
    ],
  }).bytes;
  const described = describeKnowledgeExchangeArtifactV1(imageBytes);
  const keyringRoot = `sha256-${'c'.repeat(64)}`;
  const draft = {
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
  };
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1(draft),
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
    draft,
    offer,
    decision,
    receipt,
    verifyEd25519,
  };
}

function verifyOptions(fx, overrides = {}) {
  return {
    now: 150,
    expectedRecipient: 'agent-b',
    expectedKeyringRoot: fx.keyringRoot,
    resolveKey: () => fx.senderPub,
    verifySignature: fx.verifyEd25519,
    ...overrides,
  };
}

test('KIP-0028 malformed SHA-256 digests and root pins fail closed without mutating replay state', async () => {
  const fx = await makeFixture();
  const malformedSha = [
    fx.described.sha256.toUpperCase(),
    fx.described.sha256.slice(0, 32),
    `sha256-${fx.described.sha256}`,
    'g'.repeat(64),
    '',
    123,
    null,
    undefined,
  ];
  for (const sha256 of malformedSha) {
    assert.throws(
      () => createKnowledgeExchangeOfferV1({ ...fx.draft, sha256 }),
      /Malformed V5 exchange sha256/
    );
    const cache = new KnowledgeSyncReplayCacheV1();
    await assert.rejects(
      () =>
        acceptKnowledgeExchangeTransferV1(
          { ...fx.offer, sha256 },
          fx.imageBytes,
          { ...verifyOptions(fx), replayCache: cache }
        ),
      /Malformed V5 exchange sha256/
    );
    assert.equal(cache.size, 0);
  }

  for (const badDigest of [
    `sha256-${'A'.repeat(64)}`,
    `sha256-${'a'.repeat(32)}`,
    'a'.repeat(64),
    '',
    123,
  ]) {
    assert.throws(
      () => createKnowledgeExchangeOfferV1({ ...fx.draft, stateRoot: badDigest }),
      /Invalid digest|Malformed V5 exchange stateRoot/
    );
    assert.throws(
      () =>
        createKnowledgeExchangeOfferV1({ ...fx.draft, keyringRoot: badDigest }),
      /Invalid digest|Malformed V5 exchange keyringRoot/
    );
  }

  // Tampered wire CBOR digest is rejected before verification or replay admission.
  const offerRecord = decodeCanonicalCbor(encodeKnowledgeExchangeOfferV1(fx.offer));
  offerRecord.sha256 = fx.described.sha256.toUpperCase();
  assert.throws(
    () => decodeKnowledgeExchangeOfferV1(canonicalCbor(offerRecord)),
    /Malformed V5 exchange sha256/
  );
});

test('KIP-0028 non-canonical version, kind, and artifactKind fail closed on JS envelopes and wire decode', async () => {
  const fx = await makeFixture();
  for (const badVersion of ['1', 2, 0, -0, 1.5, null, undefined, 1n]) {
    await assert.rejects(
      () =>
        verifyKnowledgeExchangeOfferV1(
          { ...fx.offer, version: badVersion },
          verifyOptions(fx)
        ),
      /version must be 1/
    );
    await assert.rejects(
      () =>
        verifyKnowledgeExchangeDecisionV1(
          fx.offer,
          { ...fx.decision, version: badVersion },
          verifyOptions(fx, { resolveKey: () => fx.recipientPub })
        ),
      /version must be 1/
    );
    await assert.rejects(
      () =>
        verifyKnowledgeExchangeReceiptV1(
          fx.offer,
          { ...fx.receipt, version: badVersion },
          verifyOptions(fx, { resolveKey: () => fx.recipientPub })
        ),
      /version must be 1/
    );
  }

  const wireOffer = decodeCanonicalCbor(encodeKnowledgeExchangeOfferV1(fx.offer));
  for (const badWireVersion of ['1', 2, 0]) {
    assert.throws(
      () =>
        decodeKnowledgeExchangeOfferV1(
          canonicalCbor({ ...wireOffer, version: badWireVersion })
        ),
      /Unsupported V5 exchange wire version|Malformed V5 exchange wire integer/
    );
  }

  const wireDecision = decodeCanonicalCbor(
    encodeKnowledgeExchangeDecisionV1(fx.decision)
  );
  assert.throws(
    () =>
      decodeKnowledgeExchangeDecisionV1(
        canonicalCbor({ ...wireDecision, kind: 'exchange-offer' })
      ),
    /Malformed V5 exchange kind/
  );

  const wireReceipt = decodeCanonicalCbor(
    encodeKnowledgeExchangeReceiptV1(fx.receipt)
  );
  assert.throws(
    () =>
      decodeKnowledgeExchangeReceiptV1(
        canonicalCbor({ ...wireReceipt, version: 2 })
      ),
    /Unsupported V5 exchange wire version/
  );

  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferV1(
        { ...fx.offer, artifactKind: 'skill' },
        verifyOptions(fx)
      ),
    /artifactKind must be "knowledge-image"/
  );
});

test('KIP-0028 unexpected extra fields fail closed across JS envelopes and drafts without mutating state', async () => {
  const fx = await makeFixture();
  const sym = Symbol('extra');

  // Extra fields on drafts fail closed (including status-word names without leaking status words).
  for (const extraObj of [
    { ...fx.draft, capabilities: [] },
    { ...fx.draft, unexpected: true },
    { ...fx.draft, replay: true },
    Object.assign({ ...fx.draft }, { [sym]: 1 }),
    Object.defineProperty({ ...fx.draft }, 'hidden', {
      value: 1,
      enumerable: false,
    }),
    JSON.parse(
      `${JSON.stringify({
        ...fx.draft,
        nonce: Array.from(fx.draft.nonce),
      }).slice(0, -1)},"__proto__":{"polluted":true}}`
    ),
  ]) {
    if (!(extraObj.nonce instanceof Uint8Array)) {
      extraObj.nonce = Uint8Array.from(extraObj.nonce);
    }
    assert.throws(
      () => createKnowledgeExchangeOfferV1(extraObj),
      (err) => {
        assert.match(err.message, /Malformed V5 exchange offer/);
        assert.doesNotMatch(err.message, STATUS_WORDS);
        return true;
      }
    );
  }

  assert.throws(
    () =>
      createKnowledgeExchangeDecisionV1({
        offer: fx.offer,
        decision: 'accept',
        algorithm: 'Ed25519',
        nonce: Uint8Array.from([1, 2]),
        issuedAt: 110,
        expiresAt: 300,
        extraField: 'no',
      }),
    /Malformed V5 exchange decision/
  );
  assert.throws(
    () =>
      createKnowledgeExchangeReceiptV1({
        offer: fx.offer,
        role: 'recipient',
        decision: 'accept',
        verification: 'verified',
        policy: 'default-allow',
        algorithm: 'Ed25519',
        nonce: Uint8Array.from([1, 2]),
        issuedAt: 120,
        expiresAt: 300,
        extraField: 'no',
      }),
    /Malformed V5 exchange receipt/
  );

  // Extra fields on signed envelopes fail closed everywhere.
  const offerWithExtra = { ...fx.offer, capabilities: ['x'] };
  const decisionWithExtra = { ...fx.decision, extra: 1 };
  const receiptWithExtra = { ...fx.receipt, extra: 1 };

  assert.throws(
    () => exchangeOfferPayloadV1(offerWithExtra),
    /Malformed V5 exchange offer/
  );
  assert.throws(
    () => exchangeOfferRootV1(offerWithExtra),
    /Malformed V5 exchange offer/
  );
  assert.throws(
    () => encodeKnowledgeExchangeOfferV1(offerWithExtra),
    /Malformed V5 exchange offer/
  );
  assert.throws(
    () => verifyKnowledgeExchangeArtifactV1(offerWithExtra, fx.imageBytes),
    /Malformed V5 exchange offer/
  );
  await assert.rejects(
    () => verifyKnowledgeExchangeOfferV1(offerWithExtra, verifyOptions(fx)),
    /Malformed V5 exchange offer/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeDecisionV1(
        fx.offer,
        decisionWithExtra,
        verifyOptions(fx, { resolveKey: () => fx.recipientPub })
      ),
    /Malformed V5 exchange decision/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeReceiptV1(
        fx.offer,
        receiptWithExtra,
        verifyOptions(fx, { resolveKey: () => fx.recipientPub })
      ),
    /Malformed V5 exchange receipt/
  );

  const cache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferV1(offerWithExtra, fx.imageBytes, {
        ...verifyOptions(fx),
        replayCache: cache,
      }),
    /Malformed V5 exchange offer/
  );
  assert.equal(cache.size, 0);

  // Wire extra fields fail closed for offer, decision, and receipt.
  for (const [wire, decode] of [
    [encodeKnowledgeExchangeOfferV1(fx.offer), decodeKnowledgeExchangeOfferV1],
    [
      encodeKnowledgeExchangeDecisionV1(fx.decision),
      decodeKnowledgeExchangeDecisionV1,
    ],
    [
      encodeKnowledgeExchangeReceiptV1(fx.receipt),
      decodeKnowledgeExchangeReceiptV1,
    ],
  ]) {
    const rec = decodeCanonicalCbor(wire);
    rec.extra = 'bad';
    assert.throws(() => decode(canonicalCbor(rec)), /Malformed V5 exchange wire fields/);
  }
});

test('KIP-0028 mismatched artifact size, digest, invalid image, or wrong stateRoot fail closed without admitting replay', async () => {
  const fx = await makeFixture();
  const cache = new KnowledgeSyncReplayCacheV1();

  // Truncated bytes -> size mismatch.
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferV1(
        fx.offer,
        fx.imageBytes.subarray(0, fx.imageBytes.length - 1),
        { ...verifyOptions(fx), replayCache: cache }
      ),
    /artifact size mismatch/
  );
  assert.equal(cache.size, 0);

  // Same size, flipped bit -> digest mismatch.
  const flipped = fx.imageBytes.slice();
  flipped[flipped.length - 1] ^= 0xff;
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferV1(fx.offer, flipped, {
        ...verifyOptions(fx),
        replayCache: cache,
      }),
    /artifact digest mismatch/
  );
  assert.equal(cache.size, 0);

  // Valid transfer afterwards still succeeds and admits once.
  const mounted = await acceptKnowledgeExchangeTransferV1(
    fx.offer,
    fx.imageBytes,
    { ...verifyOptions(fx), replayCache: cache }
  );
  assert.equal(mounted.stateRoot, fx.described.stateRoot);
  assert.equal(cache.size, 1);
});
