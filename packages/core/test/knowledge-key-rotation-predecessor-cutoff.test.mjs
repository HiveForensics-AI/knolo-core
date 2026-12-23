import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyKnowledgeKeyRotationV5,
  verifyKnowledgeKeyRotationV5,
} from '../dist/index.js';

const OLD_KEY = new Uint8Array(32).fill(1);
const NEXT_KEY = new Uint8Array(32).fill(2);
const ROGUE_KEY = new Uint8Array(32).fill(3);

function keyring(oldKey) {
  return {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-old',
        algorithm: 'Ed25519',
        publicKey: OLD_KEY,
        notBefore: 0,
        ...oldKey,
      },
    ],
    rotations: [],
  };
}

function rotation(fields) {
  return {
    version: 1,
    kind: 'key-rotation',
    issuer: 'root',
    issuerKeyId: 'root-old',
    principal: 'root',
    previousKeyId: 'root-old',
    keyId: 'root-next',
    algorithm: 'Ed25519',
    publicKey: NEXT_KEY,
    notBefore: 200,
    issuedAt: 150,
    expiresAt: 5000,
    signature: new Uint8Array([1]),
    ...fields,
  };
}

const options = (now) => ({
  now,
  resolveKey: () => OLD_KEY,
  verifySignature: () => true,
});

test('a rotation cuts a later scheduled predecessor revocation to notBefore', () => {
  const applied = applyKnowledgeKeyRotationV5(
    keyring({ revokedAt: 1000 }),
    rotation(),
    options(150)
  );
  const old = applied.keys.find((key) => key.keyId === 'root-old');
  assert.equal(old.revokedAt, 200);

  // The rotated-away key can no longer issue a rotation after the cutoff.
  const rogue = rotation({
    previousKeyId: 'root-next',
    keyId: 'root-rogue',
    publicKey: ROGUE_KEY,
    notBefore: 300,
    issuedAt: 300,
  });
  assert.throws(
    () => verifyKnowledgeKeyRotationV5(applied, rogue, options(300)),
    /issuer key is unavailable/i
  );
});

test('a rotation keeps an earlier predecessor revocation', () => {
  const applied = applyKnowledgeKeyRotationV5(
    keyring({ notBefore: 0, notAfter: 4000, revokedAt: 180 }),
    rotation({ issuedAt: 150, notBefore: 200 }),
    options(150)
  );
  assert.equal(
    applied.keys.find((key) => key.keyId === 'root-old').revokedAt,
    180
  );
});

test('a rotation still records the cutoff when the predecessor had none', () => {
  const applied = applyKnowledgeKeyRotationV5(
    keyring({}),
    rotation(),
    options(150)
  );
  const old = applied.keys.find((key) => key.keyId === 'root-old');
  assert.equal(old.revokedAt, 200);
  assert.equal(applied.sequence, 1);
});
