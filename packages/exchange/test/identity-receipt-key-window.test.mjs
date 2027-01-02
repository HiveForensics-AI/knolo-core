import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeExchangeOfferV1,
  createKnowledgeExchangeReceiptV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
} from '@knolo/core';
import { verifyExchangeReceiptSignature } from '../dist/identity.js';

async function makeSignedReceipt({ issuedAt, expiresAt }) {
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
        bytes: new TextEncoder().encode('receipt-key-window'),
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
      issuedAt,
      expiresAt,
    }),
    pair.privateKey,
    webcrypto
  );
  const receipt = await signKnowledgeExchangeReceiptWithEd25519(
    createKnowledgeExchangeReceiptV1({
      offer,
      role: 'sender',
      decision: 'accept',
      verification: 'verified',
      policy: 'serve',
      algorithm: 'Ed25519',
      keyId: 'k1',
      nonce: new Uint8Array(16).fill(2),
      issuedAt,
      expiresAt,
    }),
    pair.privateKey,
    webcrypto
  );
  return { publicKey, receipt };
}

test('verifyExchangeReceiptSignature rejects receipts backdated before signing key notBefore', async () => {
  const { publicKey, receipt } = await makeSignedReceipt({
    issuedAt: 500,
    expiresAt: 2000,
  });

  // Key is valid at verification time now=1500, but was NOT valid at issuedAt=500.
  const keyring = {
    keys: [
      {
        principal: 'agent-a',
        keyId: 'k1',
        publicKey,
        notBefore: 1000,
        notAfter: 3000,
      },
    ],
  };

  await assert.rejects(
    () => verifyExchangeReceiptSignature(receipt, keyring, 1500),
    /outside its validity window/i
  );

  // When notBefore <= issuedAt, verification succeeds.
  await verifyExchangeReceiptSignature(
    receipt,
    {
      keys: [
        {
          principal: 'agent-a',
          keyId: 'k1',
          publicKey,
          notBefore: 500,
          notAfter: 3000,
        },
      ],
    },
    1500
  );
});

test('verifyExchangeReceiptSignature fails closed on revoked proxies and throwing getters', async () => {
  const { publicKey, receipt } = await makeSignedReceipt({
    issuedAt: 1000,
    expiresAt: 2000,
  });
  const keyring = {
    keys: [{ principal: 'agent-a', keyId: 'k1', publicKey }],
  };

  const { proxy: revokedReceipt, revoke: revokeReceipt } = Proxy.revocable(
    receipt,
    {}
  );
  revokeReceipt();
  await assert.rejects(
    () => verifyExchangeReceiptSignature(revokedReceipt, keyring, 1500),
    /Malformed V5 exchange receipt/i
  );

  const { proxy: revokedKeyring, revoke: revokeKeyring } = Proxy.revocable(
    keyring,
    {}
  );
  revokeKeyring();
  await assert.rejects(
    () => verifyExchangeReceiptSignature(receipt, revokedKeyring, 1500),
    /signing key is missing/i
  );

  const { proxy: revokedKeys, revoke: revokeKeys } = Proxy.revocable(
    keyring.keys,
    {}
  );
  revokeKeys();
  await assert.rejects(
    () => verifyExchangeReceiptSignature(receipt, { keys: revokedKeys }, 1500),
    /signing key is missing/i
  );
});
