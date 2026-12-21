import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  applyKnowledgeKeyRotationV5,
  deserializeAuthorityKeyringV1,
  serializeAuthorityKeyringV1,
  verifyKnowledgeKeyRotationV5,
} from '../dist/index.js';

function makeBase() {
  const issuerPub = Uint8Array.from([1, 2, 3, 4]);
  const nextPub = Uint8Array.from([5, 6, 7, 8]);
  const sig = Uint8Array.from([9, 10, 11, 12]);
  const keyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'k1',
        algorithm: 'Ed25519',
        publicKey: issuerPub,
        notBefore: 0,
      },
    ],
    rotations: [],
  };
  const record = {
    version: 1,
    kind: 'key-rotation',
    issuer: 'root',
    issuerKeyId: 'k1',
    principal: 'root',
    previousKeyId: 'k1',
    keyId: 'k2',
    algorithm: 'Ed25519',
    publicKey: nextPub,
    notBefore: 100,
    issuedAt: 100,
    expiresAt: 500,
    signature: sig,
  };
  return { issuerPub, nextPub, sig, keyring, record };
}

test('applyKnowledgeKeyRotationV5 snapshots rotation once to block getter TOCTOU between verify and apply', () => {
  const { issuerPub, nextPub, keyring, record } = makeBase();
  const roguePub = Uint8Array.from([99, 99, 99, 99]);
  let pubReads = 0;
  const toctouRecord = { ...record };
  Object.defineProperty(toctouRecord, 'publicKey', {
    enumerable: true,
    get() {
      pubReads += 1;
      return pubReads === 1 ? nextPub : roguePub;
    },
  });
  const applied = applyKnowledgeKeyRotationV5(keyring, toctouRecord, {
    now: 150,
    resolveKey: () => issuerPub,
    verifySignature: () => true,
  });
  assert.equal(pubReads, 1);
  const installed = applied.keys.find((k) => k.keyId === 'k2');
  assert.deepEqual(installed.publicKey, nextPub);
});

test('V5 key rotation rejects forged Uint8Array prototypes, detached keys, and inherited fields while accepting cross-realm Uint8Array', () => {
  const { issuerPub, keyring, record } = makeBase();

  // Forged Uint8Array prototype on resolved key or publicKey must fail closed.
  const forged = Object.create(Uint8Array.prototype);
  assert.equal(forged instanceof Uint8Array, true);
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(keyring, record, {
        now: 150,
        resolveKey: () => forged,
        verifySignature: () => true,
      }),
    /signature verification failed/i
  );
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(
        keyring,
        { ...record, publicKey: forged },
        { now: 150, resolveKey: () => issuerPub, verifySignature: () => true }
      ),
    /Malformed V5 key rotation/i
  );

  // Detached Uint8Array must fail closed.
  const ab = new ArrayBuffer(4);
  const detached = new Uint8Array(ab);
  detached.set(issuerPub);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(keyring, record, {
        now: 150,
        resolveKey: () => detached,
        verifySignature: () => true,
      }),
    /signature verification failed/i
  );

  // Cross-realm Uint8Array works for both resolveKey and deserializeAuthorityKeyringV1.
  const crossKey = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(issuerPub),
  });
  assert.equal(crossKey instanceof Uint8Array, false);
  verifyKnowledgeKeyRotationV5(keyring, record, {
    now: 150,
    resolveKey: () => crossKey,
    verifySignature: () => true,
  });

  const encoded = serializeAuthorityKeyringV1(keyring);
  const crossEncoded = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(encoded),
  });
  assert.equal(deserializeAuthorityKeyringV1(crossEncoded).keys.length, 1);
});
