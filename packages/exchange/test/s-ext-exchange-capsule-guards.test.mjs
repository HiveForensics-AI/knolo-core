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
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('cap-test'),
        meta: {},
      },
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

  await assert.rejects(
    () => attachExchangeCapsule(strippedErr),
    /input must be an object/
  );
  await assert.rejects(
    () => attachExchangeCapsule(tagSpoofedErr),
    /input must be an object/
  );
  await assert.rejects(
    () => attachExchangeCapsule(reparentedDate),
    /input must be an object/
  );
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer: strippedErr,
        capsule,
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    /offer must be an object/
  );
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring: reparentedDate,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    /keyring must be an object/
  );
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring,
        now: NOW,
        expectedRecipient: '   ',
      }),
    /requires an expected recipient/
  );
  for (const badNow of [-1, -0, Number.NaN, 1.5, '100']) {
    await assert.rejects(
      () =>
        attachExchangeCapsule({
          offer,
          capsule,
          keyring,
          now: badNow,
          expectedRecipient: 'agent-b',
        }),
      /now must be a non-negative safe integer/
    );
  }

  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const boxedNum = new Number(42);
  Object.setPrototypeOf(boxedNum, null);
  const strippedExotics = [
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(Promise.resolve(), null),
    Object.setPrototypeOf(rejected, null),
    boxedNum,
  ];
  for (const exotic of strippedExotics) {
    await assert.rejects(
      () => attachExchangeCapsule(exotic),
      /V5 exchange capsule input must be an object\./
    );
    await assert.rejects(
      () =>
        attachExchangeCapsule({
          offer: exotic,
          capsule,
          keyring,
          now: NOW,
          expectedRecipient: 'agent-b',
        }),
      /V5 exchange capsule offer must be an object\./
    );
    await assert.rejects(
      () =>
        attachExchangeCapsule({
          offer,
          capsule,
          keyring: exotic,
          now: NOW,
          expectedRecipient: 'agent-b',
        }),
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
    () =>
      attachExchangeCapsule({
        offer: revoked.proxy,
        capsule,
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    /V5 exchange capsule offer must be an object\./
  );
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring: { keyringRoot: KEYRING_ROOT, keys: revoked.proxy },
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /keyring keys must be an array/.test(err.message)
  );
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer: { ...offer, nonce: revoked.proxy },
        capsule,
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    (err) => err instanceof Error && !(err instanceof TypeError)
  );
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule: revoked.proxy,
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /V5 exchange capsule must be an object/.test(err.message)
  );

  // Throwing getter on input/offer and huge sparse or -0 length keyring.keys fail closed cleanly.
  const throwingInput = {
    get expectedRecipient() {
      throw new TypeError('trap');
    },
  };
  await assert.rejects(
    () => attachExchangeCapsule(throwingInput),
    /V5 exchange capsule input must be an object\./
  );

  const hugeSparseKeys = [];
  hugeSparseKeys.length = 1_000_000_000;
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring: { keyringRoot: KEYRING_ROOT, keys: hugeSparseKeys },
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    /keyring keys must be dense/
  );

  const negZeroKeys = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring: { keyringRoot: KEYRING_ROOT, keys: negZeroKeys },
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    /keyring keys must be dense/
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
  // Mutate live buffers after synchronous entry -- verification must still succeed on the snapshot.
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
    () =>
      attachExchangeCapsule({
        offer: { ...offer, nonce: detachedView },
        capsule,
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /detached/.test(err.message)
  );

  // SharedArrayBuffer-backed Uint8Array snapshots cleanly without triggering ArrayBuffer.prototype.detached TypeError.
  const sabFixture = await makeFixture();
  const sab = new SharedArrayBuffer(sabFixture.offer.nonce.byteLength);
  const sharedNonce = new Uint8Array(sab);
  sharedNonce.set(sabFixture.offer.nonce);
  const pendingSab = attachExchangeCapsule({
    offer: { ...sabFixture.offer, nonce: sharedNonce },
    capsule: sabFixture.capsule,
    keyring: sabFixture.keyring,
    now: NOW,
    expectedRecipient: 'agent-b',
  });
  sharedNonce.fill(0);
  const verifiedSab = await pendingSab;
  assert.equal(verifiedSab.stateRoot, sabFixture.capsule.stateRoot);
});

test('attachExchangeCapsule rejects detached 0-byte buffers, shrunk OOB resizable views, mutating length proxies, extra Web exotics, and inherited prototype properties', async () => {
  const { offer, capsule, keyring } = await makeFixture();

  // Detached 0-byte ArrayBuffer must be rejected with /detached/ (Node 20 & 22 safe).
  const emptyAb = new ArrayBuffer(0);
  const detachedEmpty = new Uint8Array(emptyAb);
  structuredClone(emptyAb, { transfer: [emptyAb] });
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer: { ...offer, nonce: detachedEmpty },
        capsule,
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /detached/.test(err.message)
  );

  // Shrunk out-of-bounds ResizableArrayBuffer view rejected cleanly in O(1) without TypeError.
  const rab = new ArrayBuffer(16, { maxByteLength: 32 });
  const oobView = new Uint8Array(rab, 4, 8);
  rab.resize(2);
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer: { ...offer, nonce: oobView },
        capsule,
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /invalid Uint8Array/.test(err.message)
  );

  // Mutating length 0 -> -0 on keyring.keys rejected via Object.is.
  let lenReads = 0;
  const mutKeys = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring: { keyringRoot: KEYRING_ROOT, keys: mutKeys },
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    /keyring keys must be dense/
  );

  // Additional stripped Web exotic built-ins rejected cleanly.
  const strip = (obj) => Object.setPrototypeOf(obj, null);
  for (const exotic of [
    strip(new URL('https://example.com')),
    strip(new URLSearchParams('a=1')),
    strip(new DOMException('boom')),
    strip(new AbortController()),
    strip(new AbortController().signal),
    strip(new Blob(['a'])),
    strip(new TextEncoder()),
    strip(new TextDecoder()),
  ]) {
    await assert.rejects(
      () => attachExchangeCapsule(exotic),
      /V5 exchange capsule input must be an object\./
    );
  }

  // Inherited properties and throwing accessors on local prototypes are ignored/rejected cleanly.
  const inheritedInputProto = Object.create(null);
  inheritedInputProto.expectedRecipient = 'agent-b';
  inheritedInputProto.offer = offer;
  inheritedInputProto.capsule = capsule;
  inheritedInputProto.keyring = keyring;
  inheritedInputProto.now = NOW;
  await assert.rejects(
    () => attachExchangeCapsule(Object.create(inheritedInputProto)),
    /requires an expected recipient/
  );

  let localAccessorHits = 0;
  const throwingOfferProto = Object.create(null);
  Object.defineProperty(throwingOfferProto, 'nonce', {
    get() {
      localAccessorHits += 1;
      throw new Error('inherited nonce getter invoked');
    },
    set() {
      localAccessorHits += 1;
      throw new Error('inherited nonce setter invoked');
    },
    enumerable: true,
    configurable: true,
  });
  const offerMissingOwnNonce = Object.create(throwingOfferProto);
  for (const [k, v] of Object.entries(offer)) {
    if (k === 'nonce') continue;
    Object.defineProperty(offerMissingOwnNonce, k, {
      value: v,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer: offerMissingOwnNonce,
        capsule,
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    (err) => err instanceof Error && !/inherited nonce/.test(err.message)
  );
  assert.equal(localAccessorHits, 0);

  const inheritedNonceProto = Object.create(null);
  inheritedNonceProto.nonce = offer.nonce;
  const offerWithInheritedNonce = Object.create(inheritedNonceProto);
  for (const [k, v] of Object.entries(offer)) {
    if (k === 'nonce') continue;
    Object.defineProperty(offerWithInheritedNonce, k, {
      value: v,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer: offerWithInheritedNonce,
        capsule,
        keyring,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    (err) => err instanceof Error
  );

  const throwingKeyringProto = Object.create(null);
  Object.defineProperty(throwingKeyringProto, 'keys', {
    get() {
      localAccessorHits += 1;
      throw new Error('inherited keys getter invoked');
    },
    set() {
      localAccessorHits += 1;
      throw new Error('inherited keys setter invoked');
    },
    enumerable: true,
    configurable: true,
  });
  const keyringMissingOwnKeys = Object.create(throwingKeyringProto);
  Object.defineProperty(keyringMissingOwnKeys, 'keyringRoot', {
    value: keyring.keyringRoot,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring: keyringMissingOwnKeys,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    (err) => err instanceof Error && !/inherited keys/.test(err.message)
  );
  assert.equal(localAccessorHits, 0);

  const inheritedKeysProto = Object.create(null);
  inheritedKeysProto.keys = keyring.keys;
  const keyringWithInheritedKeys = Object.create(inheritedKeysProto);
  Object.defineProperty(keyringWithInheritedKeys, 'keyringRoot', {
    value: keyring.keyringRoot,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  await assert.rejects(
    () =>
      attachExchangeCapsule({
        offer,
        capsule,
        keyring: keyringWithInheritedKeys,
        now: NOW,
        expectedRecipient: 'agent-b',
      }),
    (err) => err instanceof Error
  );

  // Own properties on objects backed by local prototypes with throwing accessors snapshot cleanly.
  const offerWithOwnFields = Object.create(throwingOfferProto);
  for (const [k, v] of Object.entries(offer)) {
    Object.defineProperty(offerWithOwnFields, k, {
      value: v,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  const keyringWithOwnFields = Object.create(throwingKeyringProto);
  for (const [k, v] of Object.entries(keyring)) {
    Object.defineProperty(keyringWithOwnFields, k, {
      value: v,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  const ok = await attachExchangeCapsule({
    offer: offerWithOwnFields,
    capsule,
    keyring: keyringWithOwnFields,
    now: NOW,
    expectedRecipient: 'agent-b',
  });
  assert.equal(ok.stateRoot, capsule.stateRoot);
  assert.equal(localAccessorHits, 0);
});
