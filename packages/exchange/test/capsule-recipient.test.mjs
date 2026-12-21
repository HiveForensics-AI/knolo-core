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

// A valid capsule under a validly signed offer from agent-a to agent-c.
async function offerToAgentC() {
  const sender = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const keyring = {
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
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('capsule-parent'),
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
      recipient: 'agent-c',
      artifactKind: 'knowledge-image',
      sha256: described.sha256,
      stateRoot: described.stateRoot,
      sizeBytes: described.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'agent-a-1',
      nonce: Uint8Array.from([1, 2, 3, 4]),
      issuedAt: NOW,
      expiresAt: NOW + 300_000,
    }),
    sender.privateKey,
    crypto
  );
  return { offer, capsule, keyring };
}

test('a capsule is refused when the expected recipient is missing', async () => {
  const { offer, capsule, keyring } = await offerToAgentC();
  for (const expectedRecipient of [undefined, '']) {
    await assert.rejects(
      () =>
        attachExchangeCapsule({
          offer,
          capsule,
          keyring,
          now: NOW,
          ...(expectedRecipient === undefined ? {} : { expectedRecipient }),
        }),
      /requires an expected recipient/
    );
  }
});

test('a capsule still checks the offer against the expected recipient', async () => {
  const { offer, capsule, keyring } = await offerToAgentC();
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    /recipient mismatch/
  );
  const attached = await attachExchangeCapsule({
    offer,
    capsule,
    keyring,
    now: NOW,
    expectedRecipient: 'agent-c',
  });
  assert.equal(attached.stateRoot, offer.stateRoot);
});
