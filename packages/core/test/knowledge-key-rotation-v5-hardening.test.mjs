import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  applyKnowledgeKeyRotationV5,
  authorityKeyringRootV1,
  deserializeAuthorityKeyringV1,
  keyRotationRootV1,
  signKnowledgeKeyRotationWithEd25519,
  verifyKnowledgeKeyRotationV5,
  verifyKnowledgeKeyRotationV5Async,
} from '../dist/index.js';
import { applyKnowledgeKeyRotationV5Async } from '../dist/knowledge_key_rotation_v5.js';

async function makeFixture() {
  const oldPair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const nextPair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const evilPair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const oldPub = new Uint8Array(await webcrypto.subtle.exportKey('raw', oldPair.publicKey));
  const nextPub = new Uint8Array(await webcrypto.subtle.exportKey('raw', nextPair.publicKey));
  const evilPub = new Uint8Array(await webcrypto.subtle.exportKey('raw', evilPair.publicKey));
  const keyring = {
    version: 1,
    sequence: 0,
    keys: [{ version: 1, principal: 'root', keyId: 'root-old', algorithm: 'Ed25519', publicKey: oldPub, notBefore: 0 }],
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
      keyId: 'root-next',
      algorithm: 'Ed25519',
      publicKey: nextPub,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 300,
    },
    oldPair.privateKey,
    webcrypto
  );
  const verifyEd25519 = async (_alg, key, msg, sig) => {
    const imported = await webcrypto.subtle.importKey('raw', key, { name: 'Ed25519' }, false, ['verify']);
    return webcrypto.subtle.verify('Ed25519', imported, sig, msg);
  };
  return { oldPub, nextPub, evilPub, keyring, record, verifyEd25519 };
}

function makeDetachedUint8Array() {
  const buf = new ArrayBuffer(32);
  const view = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  return view;
}

test('V5 key rotation snapshots records once to block getter TOCTOU expiry and key-swap attacks', async () => {
  const fx = await makeFixture();

  // Expired signed rotation tries to return expiresAt=1000 during window check and 300 during signing payload hash.
  let expiresReads = 0;
  const toctouExpired = { ...fx.record };
  Object.defineProperty(toctouExpired, 'expiresAt', {
    enumerable: true,
    get() {
      expiresReads += 1;
      return expiresReads === 1 ? 1000 : 300;
    },
  });
  await assert.rejects(
    () =>
      verifyKnowledgeKeyRotationV5Async(fx.keyring, toctouExpired, {
        now: 500,
        resolveKey: () => fx.oldPub,
        verifySignature: fx.verifyEd25519,
      }),
    /signature verification failed|validity window/i
  );
  assert.equal(expiresReads, 1);

  // applyKnowledgeKeyRotationV5Async must read record.publicKey once so a getter cannot verify nextPub then install evilPub.
  let pubReads = 0;
  const toctouKeySwap = { ...fx.record };
  Object.defineProperty(toctouKeySwap, 'publicKey', {
    enumerable: true,
    get() {
      pubReads += 1;
      return pubReads === 1 ? fx.nextPub : fx.evilPub;
    },
  });
  const applied = await applyKnowledgeKeyRotationV5Async(fx.keyring, toctouKeySwap, {
    now: 150,
    resolveKey: () => fx.oldPub,
    verifySignature: fx.verifyEd25519,
  });
  assert.equal(pubReads, 1);
  const installed = applied.keys.find((k) => k.keyId === 'root-next');
  assert.deepEqual([...installed.publicKey], [...fx.nextPub]);
});

test('V5 key rotation rejects inherited inputs, sparse arrays, detached buffers, null keyrings/options, and null-byte key ID collisions', async () => {
  const fx = await makeFixture();

  // Prototype-inherited keyring, rotation, or options must fail closed.
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(Object.create(fx.keyring), fx.record, {
        now: 150,
        resolveKey: () => fx.oldPub,
        verifySignature: () => true,
      }),
    /Malformed V5 authority keyring/i
  );
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(fx.keyring, Object.create(fx.record), {
        now: 150,
        resolveKey: () => fx.oldPub,
        verifySignature: () => true,
      }),
    /Malformed V5 key rotation/i
  );
  assert.throws(
    () => verifyKnowledgeKeyRotationV5(fx.keyring, fx.record, null),
    /options must be an object/i
  );
  assert.throws(
    () => applyKnowledgeKeyRotationV5(null, fx.record, { now: 150, resolveKey: () => fx.oldPub, verifySignature: () => true }),
    /Malformed V5 authority keyring/i
  );

  // Sparse keys array must fail closed with domain error.
  const sparseKeys = new Array(1);
  assert.throws(
    () => authorityKeyringRootV1({ ...fx.keyring, keys: sparseKeys }),
    /Malformed V5 authority key/i
  );

  // Detached publicKey / signature / serialized bytes must fail closed.
  assert.throws(
    () => keyRotationRootV1({ ...fx.record, signature: makeDetachedUint8Array() }),
    /Malformed V5 key rotation/i
  );
  assert.throws(
    () => deserializeAuthorityKeyringV1(makeDetachedUint8Array()),
    /Expected V5 authority keyring bytes/i
  );
  assert.throws(
    () => deserializeAuthorityKeyringV1(null),
    /Expected V5 authority keyring bytes/i
  );

  // Distinct (principal, keyId) pairs that only collide under NUL-concatenation must not be falsely treated as duplicates.
  const nulKeyring = {
    version: 1,
    sequence: 0,
    keys: [
      { version: 1, principal: 'a\0b', keyId: 'c', algorithm: 'Ed25519', publicKey: fx.oldPub, notBefore: 0 },
      { version: 1, principal: 'a', keyId: 'b\0c', algorithm: 'Ed25519', publicKey: fx.nextPub, notBefore: 0 },
    ],
    rotations: [],
  };
  assert.match(authorityKeyringRootV1(nulKeyring), /^sha256-[0-9a-f]{64}$/);
});
