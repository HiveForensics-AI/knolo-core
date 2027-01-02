import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
  signKnowledgeExchangeOfferWithEd25519,
  verifyKnowledgeExchangeOfferWithEd25519,
} from '../dist/index.js';

async function makeSignedOffer() {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const publicKey = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', pair.publicKey)
  );
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('crypto-nan'),
        meta: {},
      },
    ],
  });
  const described = describeKnowledgeExchangeArtifactV1(image.bytes);
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'k1',
      nonce: new Uint8Array(16).fill(1),
      issuedAt: 100,
      expiresAt: 1000,
    }),
    pair.privateKey,
    webcrypto
  );
  return { publicKey, offer };
}

test('verifyKnowledgeExchangeOfferWithEd25519 rejects NaN/invalid now and revoked Proxy keyrings', async () => {
  const { publicKey, offer } = await makeSignedOffer();
  const keyring = {
    keys: [
      {
        principal: 'agent-a',
        keyId: 'k1',
        publicKey,
        notBefore: 100,
        notAfter: 2000,
        revokedAt: 500,
      },
    ],
  };

  for (const badNow of [Number.NaN, -1, -0, 1.5, Number.POSITIVE_INFINITY]) {
    await assert.rejects(
      () =>
        verifyKnowledgeExchangeOfferWithEd25519(
          offer,
          keyring,
          badNow,
          webcrypto
        ),
      /validity window|timestamp is invalid/i
    );
  }

  const { proxy: revokedKeyring, revoke: revokeKeyring } = Proxy.revocable(
    keyring,
    {}
  );
  revokeKeyring();
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferWithEd25519(
        offer,
        revokedKeyring,
        200,
        webcrypto
      ),
    /signature verification failed|missing/i
  );

  const { proxy: revokedKeys, revoke: revokeKeys } = Proxy.revocable(
    keyring.keys,
    {}
  );
  revokeKeys();
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferWithEd25519(
        offer,
        { keys: revokedKeys },
        200,
        webcrypto
      ),
    /signature verification failed|missing/i
  );

  // Valid timestamp inside key validity window still passes.
  await verifyKnowledgeExchangeOfferWithEd25519(offer, keyring, 200, webcrypto);
});
