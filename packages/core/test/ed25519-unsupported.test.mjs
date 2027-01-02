import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  createCompositionAttestation,
  createCompositionRecord,
  verifyCompositionAttestation,
  withCompositionSignature,
} from '../dist/composition/index.js';
import {
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  describeKnowledgeExchangeArtifactV1,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeKeyRotationWithEd25519,
  verifyKnowledgeExchangeOfferWithEd25519,
  verifyKnowledgeKeyRotationWithEd25519,
} from '../dist/index.js';

const UNSUPPORTED =
  'WebCrypto in this runtime does not support Ed25519, so the signature was not checked.';

const image = createKnowledgeImageV5({
  actor: 'agent-a',
  sequence: 1,
  objects: [{ kind: 'chunk', bytes: Buffer.from('alpha'), meta: {} }],
});
const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
  'sign',
  'verify',
]);
const publicKey = new Uint8Array(
  await webcrypto.subtle.exportKey('raw', pair.publicKey)
);

/** WebCrypto of a browser that refuses to import the key with this error. */
function refusing(error) {
  return {
    subtle: {
      async importKey() {
        throw error;
      },
    },
  };
}

// What Chrome 136 throws, and what every engine throws for a broken key.
const unknownAlgorithm = new DOMException(
  'Algorithm: Unrecognized name',
  'NotSupportedError'
);
const brokenKey = new DOMException('Invalid key', 'DataError');
const unreadable = {
  get name() {
    throw new Error('host error');
  },
};

test('the V5 checks say when WebCrypto has no Ed25519', async () => {
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'agent-a',
      recipient: 'agent-b',
      artifactKind: 'knowledge-image',
      ...describeKnowledgeExchangeArtifactV1(image.bytes),
      algorithm: 'Ed25519',
      keyId: 'k1',
      nonce: Uint8Array.from([1, 2, 3, 4]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    pair.privateKey
  );
  const rotation = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'agent-a',
      issuerKeyId: 'k1',
      principal: 'agent-a',
      previousKeyId: 'k1',
      keyId: 'k2',
      algorithm: 'Ed25519',
      publicKey: new Uint8Array(32).fill(9),
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 300,
    },
    pair.privateKey
  );
  const key = { principal: 'agent-a', keyId: 'k1', publicKey, notBefore: 0 };
  const checks = {
    offer: (cryptoLike) =>
      verifyKnowledgeExchangeOfferWithEd25519(
        offer,
        { keys: [key] },
        150,
        cryptoLike,
        'agent-b'
      ),
    rotation: (cryptoLike) =>
      verifyKnowledgeKeyRotationWithEd25519(
        {
          version: 1,
          sequence: 0,
          keys: [{ version: 1, algorithm: 'Ed25519', ...key }],
          rotations: [],
        },
        rotation,
        150,
        cryptoLike
      ),
  };
  for (const [name, check] of Object.entries(checks)) {
    await check(webcrypto);
    await assert.rejects(
      check(refusing(unknownAlgorithm)),
      { message: UNSUPPORTED },
      name
    );
    for (const error of [brokenKey, unreadable, undefined]) {
      await assert.rejects(
        check(refusing(error)),
        /signature verification failed/,
        name
      );
    }
  }
});

test('verifyCompositionAttestation says when WebCrypto has no Ed25519', async (t) => {
  const { record } = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'image', kind: 'v5-image', bytes: image.bytes }],
  });
  const { attestation } = createCompositionAttestation({
    record,
    subject: { kind: 'composition', compositionRoot: record.compositionRoot },
    statement: 'mount',
  });
  const signed = withCompositionSignature(attestation, {
    principal: 'agent-a',
    keyId: 'k1',
    issuedAt: 100,
    expiresAt: 300,
    signature: new Uint8Array(64).fill(7),
  });
  const refusal = async (method, error) => {
    const mocked = t.mock.method(globalThis.crypto.subtle, method, async () => {
      throw error;
    });
    const { ok, code, path } = await verifyCompositionAttestation(signed, {
      now: 150,
      publicKey,
    });
    assert.equal(mocked.mock.callCount(), 1);
    mocked.mock.restore();
    return { ok, code, path };
  };
  for (const method of ['importKey', 'verify']) {
    assert.deepEqual(await refusal(method, unknownAlgorithm), {
      ok: false,
      code: 'ATTESTATION_INVALID',
      path: 'signature',
    });
    for (const error of [brokenKey, unreadable, undefined]) {
      assert.deepEqual(await refusal(method, error), {
        ok: false,
        code: 'ATTESTATION_SIGNATURE_INVALID',
        path: 'signature.signature',
      });
    }
  }
});
