import assert from 'node:assert/strict';
import test from 'node:test';
import { webcrypto } from 'node:crypto';
import {
  createKnowledgeExchangeOfferV1,
  signKnowledgeExchangeOfferWithEd25519,
  verifyKnowledgeExchangeOfferWithEd25519,
} from '../dist/index.js';

const subtle = webcrypto.subtle;

async function signedOffer() {
  const pair = await subtle.generateKey({ name: 'Ed25519' }, false, [
    'sign',
    'verify',
  ]);
  const publicKey = new Uint8Array(
    await subtle.exportKey('raw', pair.publicKey)
  );
  const draft = createKnowledgeExchangeOfferV1({
    sender: 'agent-a',
    recipient: 'agent-b',
    artifactKind: 'knowledge-image',
    sha256: '0'.repeat(64),
    stateRoot: `sha256-${'1'.repeat(64)}`,
    sizeBytes: 1,
    algorithm: 'Ed25519',
    keyId: 'k1',
    nonce: Uint8Array.from([1]),
    issuedAt: 100,
    expiresAt: 300,
  });
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    draft,
    pair.privateKey
  );
  return {
    offer,
    key: { principal: 'agent-a', keyId: 'k1', publicKey, notBefore: 0 },
  };
}

test('an offer signed by the single key in the keyring verifies', async () => {
  const { offer, key } = await signedOffer();
  await verifyKnowledgeExchangeOfferWithEd25519(offer, { keys: [key] }, 150);
});

test('a keyring entry that is not an object fails closed instead of being skipped', async () => {
  const { offer, key } = await signedOffer();
  const REJECTED = /V5 exchange offer signature verification failed\./;
  // The sparse hole already failed closed before this change.
  await assert.rejects(
    verifyKnowledgeExchangeOfferWithEd25519(offer, { keys: [, key] }, 150),
    REJECTED
  );
  for (const entry of [null, 'junk', 7, true]) {
    await assert.rejects(
      verifyKnowledgeExchangeOfferWithEd25519(
        offer,
        { keys: [entry, key] },
        150
      ),
      REJECTED,
      `entry ${JSON.stringify(entry) ?? String(entry)} must fail closed`
    );
  }
});
