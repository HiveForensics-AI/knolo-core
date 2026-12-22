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
  encodeKnowledgeExchangeOfferV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
  verifyKnowledgeExchangeArtifactV1,
  verifyKnowledgeExchangeOfferV1,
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
        bytes: new TextEncoder().encode('exchange-offer-single-pass'),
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
    sender,
    recipient,
    senderPub,
    recipientPub,
    imageBytes,
    described,
    keyringRoot,
    draft,
    offer,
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

test('KIP-0028 offer envelope single-pass: malformed digests fail closed before digest bytes are touched', async () => {
  const fx = await makeFixture();
  const malformed = [
    { label: 'uppercase', sha256: fx.described.sha256.toUpperCase() },
    { label: 'truncated', sha256: fx.described.sha256.slice(0, 32) },
    { label: 'non-hex', sha256: 'g'.repeat(64) },
    { label: 'non-string', sha256: 123 },
    { label: 'empty', sha256: '' },
  ];
  for (const { label, sha256 } of malformed) {
    assert.throws(
      () => createKnowledgeExchangeOfferV1({ ...fx.draft, sha256 }),
      /Malformed V5 exchange sha256/i,
      `create must fail closed for ${label}`
    );
  }
  // Wire decoder rejects the same string shapes.
  for (const { label, sha256 } of malformed) {
    if (typeof sha256 !== 'string') continue;
    assert.throws(
      () =>
        decodeKnowledgeExchangeOfferV1(
          encodeKnowledgeExchangeOfferV1({ ...fx.offer, sha256 })
        ),
      /Malformed V5 exchange sha256/i,
      `decode must fail closed for ${label}`
    );
  }
});

test('KIP-0028 offer envelope single-pass: missing, empty, or non-string identity fields fail closed', async () => {
  const fx = await makeFixture();
  for (const key of ['sender', 'recipient']) {
    for (const value of [undefined, '', 42, { toString: () => 'agent-a' }]) {
      const input = { ...fx.draft };
      if (value === undefined) delete input[key];
      else input[key] = value;
      assert.throws(
        () => createKnowledgeExchangeOfferV1(input),
        /Malformed V5 exchange (sender|recipient)/i,
        `${key} must fail closed for ${JSON.stringify(value)}`
      );
    }
  }
  // Missing algorithm or non-string algorithm fails closed.
  for (const value of [undefined, 7, '']) {
    const input = { ...fx.draft };
    if (value === undefined) delete input.algorithm;
    else input.algorithm = value;
    assert.throws(
      () => createKnowledgeExchangeOfferV1(input),
      /Malformed V5 exchange algorithm/i
    );
  }
  // Empty required strings and empty/bad digests fail closed.
  for (const [key, value, pattern] of [
    ['stateRoot', undefined, /Invalid digest|Malformed V5 exchange/i],
    ['stateRoot', 'nope', /Invalid digest/i],
    ['keyringRoot', 'nope', /Invalid digest/i],
  ]) {
    const input = { ...fx.draft };
    if (value === undefined) delete input[key];
    else input[key] = value;
    assert.throws(
      () => createKnowledgeExchangeOfferV1(input),
      pattern,
      `${key} must fail closed for ${String(value)}`
    );
  }
});

test('KIP-0028 offer envelope single-pass: malformed size and digest pins fail closed before artifact checks', async () => {
  const fx = await makeFixture();
  // A tampered sizeBytes invalidates the signed offerId, so the offer snapshot
  // rejects it before any artifact work. Non-integer/negative/zero sizes are
  // rejected by the shape check.
  for (const sizeBytes of [0, fx.described.sizeBytes + 1, -1, 1.5, '10']) {
    const offer = { ...fx.offer, sizeBytes };
    await assert.rejects(
      () =>
        acceptKnowledgeExchangeTransferV1(offer, fx.imageBytes, {
          ...verifyOptions(fx),
          replayCache: new KnowledgeSyncReplayCacheV1(),
        }),
      /Malformed V5 exchange size|size mismatch|offer ID mismatch/i,
      `sizeBytes ${String(sizeBytes)} must fail closed`
    );
  }
  // A correctly-sized artifact with the wrong bytes fails on digest, not mount.
  assert.throws(
    () =>
      verifyKnowledgeExchangeArtifactV1(
        fx.offer,
        new Uint8Array(fx.imageBytes.length)
      ),
    /digest mismatch/i,
    'wrong artifact bytes must fail closed on digest'
  );
  // Truncated artifact fails on size before digest.
  assert.throws(
    () => verifyKnowledgeExchangeArtifactV1(fx.offer, new Uint8Array(0)),
    /size mismatch/i,
    'truncated artifact must fail closed on size'
  );
});

test('KIP-0028 offer envelope single-pass: a rejected acceptance leaves replay state unchanged', async () => {
  const fx = await makeFixture();
  const cache = new KnowledgeSyncReplayCacheV1();
  // Rejection before replay admission (missing now, so window check fails).
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferV1(fx.offer, fx.imageBytes, {
        ...verifyOptions(fx, { now: undefined }),
        replayCache: cache,
      }),
    /validity window/i
  );
  assert.equal(cache.size, 0, 'rejected acceptance must not mutate replay state');
  // A clean accept then admits the offerId exactly once.
  await acceptKnowledgeExchangeTransferV1(fx.offer, fx.imageBytes, {
    ...verifyOptions(fx),
    replayCache: cache,
  });
  assert.equal(cache.has(fx.offer.offerId, 150), true);
  assert.equal(cache.size, 1);
});

test('KIP-0028 offer envelope single-pass: full offer -> decision -> receipt round trip verifies once', async () => {
  const fx = await makeFixture();
  const decision = await signKnowledgeExchangeDecisionWithEd25519(
    createKnowledgeExchangeDecisionV1({
      offer: fx.offer,
      decision: 'accept',
      algorithm: 'Ed25519',
      keyId: 'agent-b-1',
      keyringRoot: fx.keyringRoot,
      nonce: Uint8Array.from([5, 6, 7, 8]),
      issuedAt: 110,
      expiresAt: 300,
    }),
    fx.recipient.privateKey,
    webcrypto
  );
  const receipt = await signKnowledgeExchangeReceiptWithEd25519(
    createKnowledgeExchangeReceiptV1({
      offer: fx.offer,
      role: 'recipient',
      decision: 'accept',
      verification: 'verified',
      policy: 'receive',
      algorithm: 'Ed25519',
      keyId: 'agent-b-1',
      keyringRoot: fx.keyringRoot,
      nonce: Uint8Array.from([9, 10, 11, 12]),
      issuedAt: 120,
      expiresAt: 300,
    }),
    fx.recipient.privateKey,
    webcrypto
  );
  const roundTripped = decodeKnowledgeExchangeOfferV1(
    encodeKnowledgeExchangeOfferV1(fx.offer)
  );
  assert.equal(roundTripped.offerId, fx.offer.offerId);
  assert.equal(roundTripped.sha256, fx.described.sha256);
  await verifyKnowledgeExchangeOfferV1(roundTripped, verifyOptions(fx));
  assert.deepEqual(
    new Uint8Array(roundTripped.nonce),
    new Uint8Array(fx.offer.nonce)
  );
  assert.equal(decision.decision, 'accept');
  assert.equal(receipt.verification, 'verified');
});
