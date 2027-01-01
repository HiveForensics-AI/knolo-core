import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
} from '../dist/index.js';

function makeBaseDraft() {
  const imageBytes = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('exchange-offer-single-pass'),
        meta: {},
      },
    ],
  }).bytes;
  const described = describeKnowledgeExchangeArtifactV1(imageBytes);
  return {
    sender: 'agent-a',
    recipient: 'agent-b',
    artifactKind: 'knowledge-image',
    sha256: described.sha256,
    stateRoot: described.stateRoot,
    sizeBytes: described.sizeBytes,
    algorithm: 'Ed25519',
    nonce: Uint8Array.from([1, 2, 3, 4]),
    issuedAt: 100,
    expiresAt: 300,
  };
}

test('createKnowledgeExchangeOfferV1 reads optional fields once per property to prevent getter TOCTOU', () => {
  const base = makeBaseDraft();
  const keyringRootA = `sha256-${'a'.repeat(64)}`;
  const keyringRootB = `sha256-${'b'.repeat(64)}`;

  const reads = {
    namespace: 0,
    keyId: 0,
    keyringRoot: 0,
  };
  const draft = { ...base };
  Object.defineProperty(draft, 'namespace', {
    enumerable: true,
    get() {
      reads.namespace += 1;
      return reads.namespace === 1 ? 'ns-alpha' : undefined;
    },
  });
  Object.defineProperty(draft, 'keyId', {
    enumerable: true,
    get() {
      reads.keyId += 1;
      return reads.keyId === 1 ? 'key-1' : 'key-2';
    },
  });
  Object.defineProperty(draft, 'keyringRoot', {
    enumerable: true,
    get() {
      reads.keyringRoot += 1;
      return reads.keyringRoot === 1 ? keyringRootA : keyringRootB;
    },
  });

  const offer = createKnowledgeExchangeOfferV1(draft);
  assert.deepEqual(reads, { namespace: 1, keyId: 1, keyringRoot: 1 });
  assert.equal(offer.namespace, 'ns-alpha');
  assert.equal(offer.keyId, 'key-1');
  assert.equal(offer.keyringRoot, keyringRootA);

  // Also ensure the offerId matches a plain offer with those exact first-read values.
  const expected = createKnowledgeExchangeOfferV1({
    ...base,
    namespace: 'ns-alpha',
    keyId: 'key-1',
    keyringRoot: keyringRootA,
  });
  assert.equal(offer.offerId, expected.offerId);
});

test('createKnowledgeExchangeOfferV1 reads undefined optional getters once without omitting or corrupting', () => {
  const base = makeBaseDraft();
  let namespaceReads = 0;
  const draft = { ...base };
  Object.defineProperty(draft, 'namespace', {
    enumerable: true,
    get() {
      namespaceReads += 1;
      return namespaceReads === 1 ? undefined : 'ns-sneaky';
    },
  });

  const offer = createKnowledgeExchangeOfferV1(draft);
  assert.equal(namespaceReads, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(offer, 'namespace'), false);
});
