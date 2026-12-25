import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeCapsuleV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
  signKnowledgeExchangeOfferWithEd25519,
} from '@knolo/core';
import { attachExchangeCapsule } from '../dist/capsule.js';

const NOW = 1_700_000_000_000;
const KEYRING_ROOT = `sha256-${'ab'.repeat(32)}`;

async function makeFixture() {
  const sender = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const publicKey = new Uint8Array(
    await crypto.subtle.exportKey('raw', sender.publicKey)
  );
  const keyring = {
    keyringRoot: KEYRING_ROOT,
    keys: [{ principal: 'agent-a', keyId: 'agent-a-1', publicKey }],
  };
  const img = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('cap-test'), meta: {} },
    ],
  });
  const described = describeKnowledgeExchangeArtifactV1(img.bytes);
  const capsule = createKnowledgeCapsuleV1({
    image: img,
    objectIds: [img.objects[0].id],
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
      nonce: Uint8Array.from([1, 2, 3, 4]),
      issuedAt: NOW,
      expiresAt: NOW + 300_000,
    }),
    sender.privateKey,
    crypto
  );
  return { offer, capsule, keyring };
}

test('attachExchangeCapsule rejects reparented/prototype-stripped exotic built-ins, blank recipient, and invalid now', async () => {
  const { offer, capsule, keyring } = await makeFixture();
  const strippedErr = new Error('x');
  Object.setPrototypeOf(strippedErr, null);
  const reparentedDate = new Date();
  Object.setPrototypeOf(reparentedDate, Object.prototype);
  const tagSpoofedErr = Object.assign(new Error('spoof'), {
    [Symbol.toStringTag]: 'Object',
    expectedRecipient: 'agent-b',
    offer,
    capsule,
    keyring,
    now: NOW,
  });

  await assert.rejects(() => attachExchangeCapsule(strippedErr), /input must be an object/);
  await assert.rejects(() => attachExchangeCapsule(tagSpoofedErr), /input must be an object/);
  await assert.rejects(() => attachExchangeCapsule(reparentedDate), /input must be an object/);
  await assert.rejects(
    () => attachExchangeCapsule({ offer: strippedErr, capsule, keyring, now: NOW, expectedRecipient: 'agent-b' }),
    /offer must be an object/,
  );
  await assert.rejects(
    () => attachExchangeCapsule({ offer, capsule, keyring: reparentedDate, now: NOW, expectedRecipient: 'agent-b' }),
    /keyring must be an object/,
  );
  await assert.rejects(
    () => attachExchangeCapsule({ offer, capsule, keyring, now: NOW, expectedRecipient: '   ' }),
    /requires an expected recipient/,
  );
  for (const badNow of [-1, -0, Number.NaN, 1.5, '100']) {
    await assert.rejects(
      () => attachExchangeCapsule({ offer, capsule, keyring, now: badNow, expectedRecipient: 'agent-b' }),
      /now must be a non-negative safe integer/,
    );
  }

  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const strippedExotics = [
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(rejected, null),
  ];
  for (const exotic of strippedExotics) {
    await assert.rejects(
      () => attachExchangeCapsule(exotic),
      /V5 exchange capsule input must be an object\./
    );
    await assert.rejects(
      () => attachExchangeCapsule({ offer: exotic, capsule, keyring, now: NOW, expectedRecipient: 'agent-b' }),
      /V5 exchange capsule offer must be an object\./
    );
    await assert.rejects(
      () => attachExchangeCapsule({ offer, capsule, keyring: exotic, now: NOW, expectedRecipient: 'agent-b' }),
      /V5 exchange capsule keyring must be an object\./
    );
  }

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  await assert.rejects(
    () => attachExchangeCapsule(revoked.proxy),
    /V5 exchange capsule input must be an object\./
  );
  await assert.rejects(
    () => attachExchangeCapsule({ offer: revoked.proxy, capsule, keyring, now: NOW, expectedRecipient: 'agent-b' }),
    /V5 exchange capsule offer must be an object\./
  );
});

test('attachExchangeCapsule snapshots offer/keyring buffers against in-flight mutation and rejects detached buffers', async () => {
  const { offer, capsule, keyring } = await makeFixture();
  const pending = attachExchangeCapsule({
    offer,
    capsule,
    keyring,
    now: NOW,
    expectedRecipient: 'agent-b',
  });
  // Mutate live buffers after synchronous entry — verification must still succeed on the snapshot.
  offer.signature.fill(0);
  offer.nonce.fill(0);
  keyring.keys[0].publicKey.fill(0);
  const verified = await pending;
  assert.equal(verified.stateRoot, capsule.stateRoot);

  // Detached buffer must be rejected cleanly (Node 20.20.2 safe structuredClone transfer).
  const ab = new ArrayBuffer(8);
  const detachedView = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  await assert.rejects(
    () => attachExchangeCapsule({
      offer: { ...offer, nonce: detachedView },
      capsule,
      keyring,
      now: NOW,
      expectedRecipient: 'agent-b',
    }),
    /detached/,
  );
});
