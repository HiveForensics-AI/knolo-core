import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeCapsuleV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
  signKnowledgeExchangeOfferWithEd25519,
} from '@knolo/core';
import { attachExchangeCapsule } from '../dist/index.js';

const KEYRING_ROOT = `sha256-${'cd'.repeat(32)}`;

async function makeSignedFixture(issuedAt = 1_700_000_000_000) {
  const sender = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const keyEntry = {
    principal: 'agent-a',
    keyId: 'agent-a-1',
    publicKey: new Uint8Array(
      await crypto.subtle.exportKey('raw', sender.publicKey)
    ),
  };
  const keyring = {
    keyringRoot: KEYRING_ROOT,
    keys: [keyEntry],
  };
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('capsule-keyring-test'),
        meta: {},
      },
    ],
  });
  const described = describeKnowledgeExchangeArtifactV1(image.bytes);
  const capsule = createKnowledgeCapsuleV1({
    image,
    objectIds: [image.objects[0].id],
  });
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
      keyringRoot: KEYRING_ROOT,
      nonce: Uint8Array.from([5, 6, 7, 8]),
      issuedAt,
      expiresAt: issuedAt + 300_000,
    }),
    sender.privateKey,
    crypto
  );
  return { keyring, keyEntry, capsule, offer };
}

test('attachExchangeCapsule rejects prototype-inherited keyring, sparse keys, negative-zero now, and non-plain records', async () => {
  const { keyring, keyEntry, capsule, offer } = await makeSignedFixture(0);

  // Prototype-inherited keyring
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring: Object.create(keyring),
        now: 0,
        expectedRecipient: 'agent-b',
      }),
    /keyring/i
  );

  // Prototype-inherited key entry inside keyring.keys
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring: { keyringRoot: KEYRING_ROOT, keys: [Object.create(keyEntry)] },
        now: 0,
        expectedRecipient: 'agent-b',
      }),
    /keyring|key/i
  );

  // Sparse keyring.keys array
  const sparseKeys = new Array(2);
  sparseKeys[1] = keyEntry;
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring: { keyringRoot: KEYRING_ROOT, keys: sparseKeys },
        now: 0,
        expectedRecipient: 'agent-b',
      }),
    /keyring|keys/i
  );

  // Negative zero for now
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring,
        now: -0,
        expectedRecipient: 'agent-b',
      }),
    /now/i
  );

  // Valid call with now === 0 and plain records still succeeds
  const verified = await attachExchangeCapsule({
    offer,
    capsule,
    keyring,
    now: 0,
    expectedRecipient: 'agent-b',
  });
  assert.equal(verified.stateRoot, capsule.stateRoot);
});

test('attachExchangeCapsule clones offer nonce and signature buffers before async verification', async () => {
  const { keyring, capsule, offer } = await makeSignedFixture(1_700_000_000_000);
  const mutableOffer = {
    ...offer,
    nonce: new Uint8Array(offer.nonce),
    signature: new Uint8Array(offer.signature),
  };
  const pending = attachExchangeCapsule({
    offer: mutableOffer,
    capsule,
    keyring,
    now: 1_700_000_000_000,
    expectedRecipient: 'agent-b',
  });
  // Zeroing caller buffers synchronously after invocation must not corrupt the in-flight snapshot.
  mutableOffer.signature.fill(0);
  mutableOffer.nonce.fill(0);
  const verified = await pending;
  assert.equal(verified.stateRoot, capsule.stateRoot);
});
