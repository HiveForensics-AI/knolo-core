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

async function setupFixture() {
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
        meta: { nested: { label: 'alpha' } },
      },
    ],
  });
  const imgB = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('image-b'),
        meta: { nested: { label: 'beta' } },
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
  return { offerA, capA, capB, keyring };
}

test('attachExchangeCapsule blocks capsule stateRoot and objects getter TOCTOU', async () => {
  const { offerA, capA, capB, keyring } = await setupFixture();

  // Getter TOCTOU on capsule.stateRoot: returns capB.stateRoot for the first two
  // reads (asDigest and state.stateRoot check) and offerA.stateRoot on the third.
  let stateRootReads = 0;
  const spoofedStateRootCapsule = {
    version: 1,
    kind: 'exchange-capsule',
    get stateRoot() {
      stateRootReads += 1;
      return stateRootReads <= 2 ? capB.stateRoot : offerA.stateRoot;
    },
    commit: capB.commit,
    objectIds: capB.objectIds,
    objects: capB.objects,
  };
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer: offerA,
        capsule: spoofedStateRootCapsule,
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    /state root mismatch/
  );

  // Getter TOCTOU on capsule.objects: returns verified object on initial reads
  // and swaps in a forged unverified object on later reads.
  let objectReads = 0;
  const forgedObject = {
    id: capB.objects[0].id,
    kind: 'claims',
    bytes: new TextEncoder().encode('forged-claim'),
    meta: { forged: true },
  };
  const getterObjectsCapsule = {
    version: capA.version,
    kind: capA.kind,
    stateRoot: capA.stateRoot,
    commit: capA.commit,
    objectIds: capA.objectIds,
    get objects() {
      objectReads += 1;
      return objectReads === 1 ? [capA.objects[0]] : [forgedObject];
    },
  };
  const attached = await attachExchangeCapsule({
    offer: offerA,
    capsule: getterObjectsCapsule,
    keyring,
    now: NOW,
    expectedRecipient: 'agent-b',
  });
  assert.equal(objectReads, 1);
  assert.equal(attached.objects.length, 1);
  assert.equal(attached.objects[0].id, capA.objects[0].id);
  assert.deepEqual(attached.objects[0].bytes, capA.objects[0].bytes);
});

test('attachExchangeCapsule isolates returned capsule from in-flight and post-return mutations and rejects malformed inputs', async () => {
  const { offerA, capA, capB, keyring } = await setupFixture();

  const expectedBytes = new Uint8Array(capA.objects[0].bytes);
  const mutableCapsule = {
    version: capA.version,
    kind: capA.kind,
    stateRoot: capA.stateRoot,
    commit: {
      ...capA.commit,
      parents: [...capA.commit.parents],
      views: { ...capA.commit.views },
    },
    objectIds: [...capA.objectIds],
    objects: [
      {
        id: capA.objects[0].id,
        kind: capA.objects[0].kind,
        bytes: new Uint8Array(capA.objects[0].bytes),
        meta: { nested: { label: 'alpha' } },
      },
    ],
  };

  const pending = attachExchangeCapsule({
    offer: offerA,
    capsule: mutableCapsule,
    keyring,
    now: NOW,
    expectedRecipient: 'agent-b',
  });
  // In-flight mutation while WebCrypto is verifying the offer must not alter the snapshot.
  mutableCapsule.stateRoot = capB.stateRoot;
  mutableCapsule.objects[0].bytes[0] ^= 0xff;
  mutableCapsule.objects[0].meta.nested.label = 'mutated-in-flight';
  mutableCapsule.objectIds.push(capB.objectIds[0]);

  const attached = await pending;
  // Post-return mutation must not affect the verified capsule either.
  mutableCapsule.objects.push(capB.objects[0]);
  mutableCapsule.commit.parents.push(capB.stateRoot);

  assert.equal(attached.stateRoot, capA.stateRoot);
  assert.equal(attached.objectIds.length, 1);
  assert.equal(attached.objects.length, 1);
  assert.deepEqual(attached.objects[0].bytes, expectedBytes);
  assert.deepEqual(attached.objects[0].meta, { nested: { label: 'alpha' } });
  assert.equal(attached.commit.parents.length, capA.commit.parents.length);

  // Detached Uint8Array in capsule.objects[0].bytes must be rejected cleanly.
  const detachedBytes = new Uint8Array(capA.objects[0].bytes);
  structuredClone(detachedBytes, { transfer: [detachedBytes.buffer] });
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer: offerA,
        capsule: {
          ...capA,
          objects: [{ ...capA.objects[0], bytes: detachedBytes }],
        },
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    /object bytes/
  );

  // Sparse capsule.objects array must fail closed.
  const sparseObjects = [];
  sparseObjects[1] = capA.objects[0];
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer: offerA,
        capsule: { ...capA, objects: sparseObjects },
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    /Malformed V5 exchange capsule object/
  );

  // Cyclic meta must fail with the CBOR nesting limit instead of overflowing the stack.
  const cyclicMeta = {};
  cyclicMeta.self = cyclicMeta;
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer: offerA,
        capsule: {
          ...capA,
          objects: [{ ...capA.objects[0], meta: cyclicMeta }],
        },
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    /V5 CBOR nesting exceeds the limit/
  );
});
