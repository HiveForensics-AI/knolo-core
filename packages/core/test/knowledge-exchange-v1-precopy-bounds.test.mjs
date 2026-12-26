import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
  KnowledgeSyncReplayCacheV1,
  acceptKnowledgeExchangeTransferV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  decodeKnowledgeExchangeDecisionV1,
  decodeKnowledgeExchangeOfferV1,
  decodeKnowledgeExchangeReceiptV1,
  describeKnowledgeExchangeArtifactV1,
  signKnowledgeExchangeOfferWithEd25519,
  verifyKnowledgeExchangeArtifactV1,
} from '../dist/index.js';

const KEYRING_ROOT = `sha256-${'c'.repeat(64)}`;

async function makeFixture() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('precopy bounds test payload'),
        meta: {},
      },
    ],
  });
  const described = describeKnowledgeExchangeArtifactV1(image.bytes);
  const senderKeys = await webcrypto.subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify']
  );
  const senderPub = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', senderKeys.publicKey)
  );
  const verify = async (_alg, keyBytes, payload, sig) => {
    const key = await webcrypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    return webcrypto.subtle.verify('Ed25519', key, sig, payload);
  };

  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      algorithm: 'Ed25519',
      keyringRoot: KEYRING_ROOT,
      nonce: Uint8Array.from([1, 2, 3, 4]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    senderKeys.privateKey
  );

  return { imageBytes: image.bytes, described, offer, senderPub, verify };
}

function trackUint8ArraySetLengths(fn) {
  const originalSet = Uint8Array.prototype.set;
  const copiedLengths = [];
  Uint8Array.prototype.set = function (source, offset) {
    copiedLengths.push(this.byteLength);
    return originalSet.call(this, source, offset);
  };
  const restore = () => {
    Uint8Array.prototype.set = originalSet;
  };
  try {
    const result = fn(copiedLengths);
    if (result && typeof result.finally === 'function') {
      return result.finally(restore);
    }
    restore();
    return result;
  } catch (error) {
    restore();
    throw error;
  }
}

test('decodeKnowledgeExchange*V1 rejects oversized wire inputs before allocating or copying', () => {
  const oversizedLen = KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1 + 1;
  const oversizedU8 = new Uint8Array(oversizedLen);
  const oversizedAb = new ArrayBuffer(oversizedLen);
  const oversizedSab = new SharedArrayBuffer(oversizedLen);

  // Shadowing byteLength to 0 must not bypass the intrinsic pre-copy size check.
  const shadowedOversized = new Uint8Array(oversizedLen);
  Object.defineProperty(shadowedOversized, 'byteLength', {
    get() {
      return 0;
    },
  });

  const decoders = [
    decodeKnowledgeExchangeOfferV1,
    decodeKnowledgeExchangeDecisionV1,
    decodeKnowledgeExchangeReceiptV1,
  ];
  const inputs = [oversizedU8, oversizedAb, oversizedSab, shadowedOversized];

  trackUint8ArraySetLengths((copiedLengths) => {
    for (const decode of decoders) {
      for (const input of inputs) {
        assert.throws(() => decode(input), {
          message: 'V5 exchange wire message exceeds the size limit.',
        });
      }
    }
    assert.deepEqual(copiedLengths, []);
  });
});

test('acceptKnowledgeExchangeTransferV1 rejects invalid, replayed, and wrong-size transfers before copying imageBytes', async () => {
  const fx = await makeFixture();
  const oversizedPayload = new Uint8Array(fx.imageBytes.byteLength + 65536);

  // 1. Expired offer fails before copying imageBytes.
  await trackUint8ArraySetLengths(async (copiedLengths) => {
    await assert.rejects(
      () =>
        acceptKnowledgeExchangeTransferV1(fx.offer, fx.imageBytes, {
          now: 999,
          expectedRecipient: 'agent-b',
          expectedKeyringRoot: KEYRING_ROOT,
          replayCache: new KnowledgeSyncReplayCacheV1(),
          resolveKey: () => fx.senderPub,
          verifySignature: fx.verify,
        }),
      /outside its validity window/i
    );
    assert.equal(copiedLengths.includes(fx.imageBytes.byteLength), false);
  });

  // 2. Wrong recipient fails before copying imageBytes.
  await trackUint8ArraySetLengths(async (copiedLengths) => {
    await assert.rejects(
      () =>
        acceptKnowledgeExchangeTransferV1(fx.offer, fx.imageBytes, {
          now: 150,
          expectedRecipient: 'agent-c',
          expectedKeyringRoot: KEYRING_ROOT,
          replayCache: new KnowledgeSyncReplayCacheV1(),
          resolveKey: () => fx.senderPub,
          verifySignature: fx.verify,
        }),
      { message: 'V5 exchange recipient mismatch.' }
    );
    assert.equal(copiedLengths.includes(fx.imageBytes.byteLength), false);
  });

  // 3. Replayed offer fails before copying imageBytes.
  const replayCache = new KnowledgeSyncReplayCacheV1();
  replayCache.acceptVerifiedRequest(
    { requestId: fx.offer.offerId, expiresAt: fx.offer.expiresAt },
    150
  );
  await trackUint8ArraySetLengths(async (copiedLengths) => {
    await assert.rejects(
      () =>
        acceptKnowledgeExchangeTransferV1(fx.offer, fx.imageBytes, {
          now: 150,
          expectedRecipient: 'agent-b',
          expectedKeyringRoot: KEYRING_ROOT,
          replayCache,
          resolveKey: () => fx.senderPub,
          verifySignature: fx.verify,
        }),
      { message: 'V5 exchange replay detected.' }
    );
    assert.equal(copiedLengths.includes(fx.imageBytes.byteLength), false);
  });

  // 4. Wrong-size imageBytes fails without copying oversizedPayload (even with shadowed byteLength).
  Object.defineProperty(oversizedPayload, 'byteLength', {
    get() {
      return fx.offer.sizeBytes;
    },
  });
  await trackUint8ArraySetLengths(async (copiedLengths) => {
    await assert.rejects(
      () =>
        acceptKnowledgeExchangeTransferV1(fx.offer, oversizedPayload, {
          now: 150,
          expectedRecipient: 'agent-b',
          expectedKeyringRoot: KEYRING_ROOT,
          replayCache: new KnowledgeSyncReplayCacheV1(),
          resolveKey: () => fx.senderPub,
          verifySignature: fx.verify,
        }),
      { message: 'V5 exchange artifact size mismatch.' }
    );
    assert.equal(
      copiedLengths.includes(oversizedPayload.buffer.byteLength),
      false
    );
  });

  // 5. verifyKnowledgeExchangeArtifactV1 also rejects wrong-size imageBytes before copying.
  trackUint8ArraySetLengths((copiedLengths) => {
    assert.throws(
      () => verifyKnowledgeExchangeArtifactV1(fx.offer, oversizedPayload),
      { message: 'V5 exchange artifact size mismatch.' }
    );
    assert.equal(
      copiedLengths.includes(oversizedPayload.buffer.byteLength),
      false
    );
  });
});
