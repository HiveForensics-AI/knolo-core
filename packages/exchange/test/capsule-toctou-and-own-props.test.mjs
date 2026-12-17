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

const NOW = 1_700_000_000_000;
const KEYRING_ROOT = `sha256-${'ab'.repeat(32)}`;

test('attachExchangeCapsule snapshots offer.stateRoot against async mutation and requires own input fields', async () => {
  const sender = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const keyring = {
    keyringRoot: KEYRING_ROOT,
    keys: [
      {
        principal: 'agent-a',
        keyId: 'agent-a-1',
        publicKey: new Uint8Array(
          await crypto.subtle.exportKey('raw', sender.publicKey)
        ),
      },
    ],
  };

  const imgA = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('image-a'),
        meta: {},
      },
    ],
  });
  const imgB = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('image-b'),
        meta: {},
      },
    ],
  });
  const describedA = describeKnowledgeExchangeArtifactV1(imgA.bytes);
  const capA = createKnowledgeCapsuleV1({
    image: imgA,
    objectIds: [imgA.objects[0].id],
  });
  const capB = createKnowledgeCapsuleV1({
    image: imgB,
    objectIds: [imgB.objects[0].id],
  });

  const offerA = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      sha256: describedA.sha256,
      stateRoot: describedA.stateRoot,
      sizeBytes: describedA.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'agent-a-1',
      keyringRoot: KEYRING_ROOT,
      nonce: Uint8Array.from([1, 2, 3, 4]),
      issuedAt: NOW,
      expiresAt: NOW + 300_000,
    }),
    sender.privateKey,
    crypto
  );

  // Mutating offer.stateRoot while async signature verification is in flight must not attach capB.
  const mutableOffer = { ...offerA };
  const pending = attachExchangeCapsule({
    offer: mutableOffer,
    capsule: capB,
    keyring,
    now: NOW,
    expectedRecipient: 'agent-b',
  });
  mutableOffer.stateRoot = imgB.stateRoot;
  await assert.rejects(() => pending, /state root mismatch/);

  // Inherited expectedRecipient on prototype chain must be rejected.
  const inheritedInput = Object.assign(
    Object.create({ expectedRecipient: 'agent-b' }),
    {
      offer: offerA,
      capsule: capA,
      keyring,
      now: NOW,
    }
  );
  await assert.rejects(
    () => attachExchangeCapsule(inheritedInput),
    /requires an expected recipient/
  );

  // Non-object input must fail closed without throwing a raw TypeError.
  await assert.rejects(
    () => attachExchangeCapsule(null),
    (err) => err instanceof Error && !(err instanceof TypeError)
  );
});
