import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncSummaryV1,
  signKnowledgeSyncRequestWithEd25519,
  verifyKnowledgeSyncRequestWithEd25519,
} from '../dist/index.js';

async function makeKeyPair() {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const publicKey = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', pair.publicKey)
  );
  return { pair, publicKey };
}

test('Ed25519 keyring and verification snapshot Uint8Array via internal TypedArray slots', async () => {
  const { pair, publicKey } = await makeKeyPair();
  const image = createKnowledgeImageV5({ objects: [] });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const summary = createKnowledgeSyncSummaryV1(image, keyringRoot);

  const unsigned = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'alice',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'k1',
    keyringRoot,
    nonce: Uint8Array.from([1, 2, 3, 4]),
    issuedAt: 100,
    expiresAt: 300,
  });

  const signed = await signKnowledgeSyncRequestWithEd25519(
    unsigned,
    pair.privateKey,
    webcrypto
  );

  // Shadow buffer/byteOffset/byteLength on the publicKey Uint8Array.
  const shadowedPub = new Uint8Array(publicKey);
  Object.defineProperty(shadowedPub, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(shadowedPub, 'byteOffset', {
    get() {
      return 999999;
    },
  });
  Object.defineProperty(shadowedPub, 'byteLength', {
    get() {
      return 0;
    },
  });

  await verifyKnowledgeSyncRequestWithEd25519(
    signed,
    {
      keyringRoot,
      keys: [{ principal: 'alice', keyId: 'k1', publicKey: shadowedPub }],
    },
    150,
    webcrypto
  );

  // Detached publicKey with a shadowed live buffer getter must fail closed.
  const ab = new ArrayBuffer(publicKey.byteLength);
  const detachedPub = new Uint8Array(ab);
  detachedPub.set(publicKey);
  structuredClone(ab, { transfer: [ab] });
  Object.defineProperty(detachedPub, 'buffer', {
    get() {
      return publicKey.buffer;
    },
  });

  await assert.rejects(
    () =>
      verifyKnowledgeSyncRequestWithEd25519(
        signed,
        {
          keyringRoot,
          keys: [{ principal: 'alice', keyId: 'k1', publicKey: detachedPub }],
        },
        150,
        webcrypto
      ),
    /key|Uint8Array|signature|Malformed/i
  );
});
