import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  signKnowledgeKeyRotationWithEd25519,
  verifyKnowledgeKeyRotationWithEd25519,
} from '../dist/index.js';

async function keyPair() {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const publicKey = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', pair.publicKey)
  );
  return { pair, publicKey };
}

test('verifyKnowledgeKeyRotationWithEd25519 fails closed on revoked Proxy keyrings and invalid now', async () => {
  const old = await keyPair();
  const next = await keyPair();
  const keyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-old',
        algorithm: 'Ed25519',
        publicKey: old.publicKey,
        notBefore: 0,
      },
    ],
    rotations: [],
  };
  const record = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-old',
      principal: 'root',
      previousKeyId: 'root-old',
      keyId: 'root-2027',
      algorithm: 'Ed25519',
      publicKey: next.publicKey,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 500,
    },
    old.pair.privateKey,
    webcrypto
  );

  const { proxy: revokedKeyring, revoke: revokeKeyring } = Proxy.revocable(
    keyring,
    {}
  );
  revokeKeyring();
  await assert.rejects(
    () =>
      verifyKnowledgeKeyRotationWithEd25519(
        revokedKeyring,
        record,
        150,
        webcrypto
      ),
    /V5 authority keyring must be an object/i
  );

  const { proxy: revokedKeys, revoke: revokeKeys } = Proxy.revocable(
    keyring.keys,
    {}
  );
  revokeKeys();
  await assert.rejects(
    () =>
      verifyKnowledgeKeyRotationWithEd25519(
        { ...keyring, keys: revokedKeys },
        record,
        150,
        webcrypto
      ),
    /V5 authority keyring must be an object/i
  );

  for (const badNow of [Number.NaN, -1, -0, 1.5]) {
    await assert.rejects(
      () =>
        verifyKnowledgeKeyRotationWithEd25519(
          keyring,
          record,
          badNow,
          webcrypto
        ),
      /validity window/i
    );
  }

  // Valid timestamp and keyring still pass.
  await verifyKnowledgeKeyRotationWithEd25519(keyring, record, 150, webcrypto);
});
