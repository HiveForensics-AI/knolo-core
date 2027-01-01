import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  applyKnowledgeKeyRotationV5,
  applyKnowledgeKeyRotationWithEd25519,
  authorityKeyringRootV1,
  canonicalCbor,
  deserializeAuthorityKeyringV1,
  serializeAuthorityKeyringV1,
  signKnowledgeKeyRotationWithEd25519,
  verifyKnowledgeKeyRotationV5,
  verifyKnowledgeKeyRotationV5Async,
  verifyKnowledgeKeyRotationWithEd25519,
} from '../dist/index.js';
import { applyKnowledgeKeyRotationV5Async } from '../dist/knowledge_key_rotation_v5.js';
import { DurableAuthorityKeyringStoreV5 } from '../dist/node.js';

async function keyPair() {
  const pair = await webcrypto.subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify']
  );
  const publicKey = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', pair.publicKey)
  );
  return { pair, publicKey };
}

test('V5 key rotation rejects forking an already-rotated predecessor during rollover or via an authority issuer', async () => {
  const ca = await keyPair();
  const k1 = await keyPair();
  const k2 = await keyPair();
  const k3 = await keyPair();
  const k4 = await keyPair();

  const initial = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'ca',
        keyId: 'ca-root',
        algorithm: 'Ed25519',
        publicKey: ca.publicKey,
        notBefore: 0,
      },
      {
        version: 1,
        principal: 'worker',
        keyId: 'worker-k1',
        algorithm: 'Ed25519',
        publicKey: k1.publicKey,
        notBefore: 0,
      },
    ],
    rotations: [],
  };

  // First rotation schedules worker-k1 -> worker-k2 starting at t=200 (issued at t=100).
  const first = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'worker',
      issuerKeyId: 'worker-k1',
      principal: 'worker',
      previousKeyId: 'worker-k1',
      keyId: 'worker-k2',
      algorithm: 'Ed25519',
      publicKey: k2.publicKey,
      notBefore: 200,
      issuedAt: 100,
      expiresAt: 500,
    },
    k1.pair.privateKey,
    webcrypto
  );
  const afterFirst = await applyKnowledgeKeyRotationWithEd25519(
    initial,
    first,
    120,
    webcrypto
  );

  // During the [100, 200) rollover window, worker-k1 is not yet past its cutoff,
  // but worker-k1 has already been rotated to worker-k2 and must not fork a second successor.
  const forkedDuringRollover = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'worker',
      issuerKeyId: 'worker-k1',
      principal: 'worker',
      previousKeyId: 'worker-k1',
      keyId: 'worker-rogue',
      algorithm: 'Ed25519',
      publicKey: k3.publicKey,
      notBefore: 220,
      issuedAt: 150,
      expiresAt: 500,
    },
    k1.pair.privateKey,
    webcrypto
  );

  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(afterFirst, forkedDuringRollover, {
        now: 150,
        resolveKey: () => k1.publicKey,
        verifySignature: () => true,
      }),
    /predecessor is already rotated/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeKeyRotationWithEd25519(
        afterFirst,
        forkedDuringRollover,
        150,
        webcrypto
      ),
    /predecessor is already rotated/i
  );
  await assert.rejects(
    () =>
      applyKnowledgeKeyRotationWithEd25519(
        afterFirst,
        forkedDuringRollover,
        150,
        webcrypto
      ),
    /predecessor is already rotated/i
  );

  // An active authority issuer (ca-root) also cannot rotate worker-k1 a second time later.
  const forkedByCa = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'ca',
      issuerKeyId: 'ca-root',
      principal: 'worker',
      previousKeyId: 'worker-k1',
      keyId: 'worker-ca-fork',
      algorithm: 'Ed25519',
      publicKey: k3.publicKey,
      notBefore: 300,
      issuedAt: 250,
      expiresAt: 500,
    },
    ca.pair.privateKey,
    webcrypto
  );
  await assert.rejects(
    () =>
      applyKnowledgeKeyRotationWithEd25519(
        afterFirst,
        forkedByCa,
        260,
        webcrypto
      ),
    /predecessor is already rotated/i
  );

  // Linear succession from the new successor (worker-k2 -> worker-k4) once worker-k2 is active succeeds.
  const linearSecond = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'worker',
      issuerKeyId: 'worker-k2',
      principal: 'worker',
      previousKeyId: 'worker-k2',
      keyId: 'worker-k4',
      algorithm: 'Ed25519',
      publicKey: k4.publicKey,
      notBefore: 260,
      issuedAt: 250,
      expiresAt: 500,
    },
    k2.pair.privateKey,
    webcrypto
  );
  const afterLinearSecond = await applyKnowledgeKeyRotationWithEd25519(
    afterFirst,
    linearSecond,
    260,
    webcrypto
  );
  assert.equal(afterLinearSecond.sequence, 2);
  assert.equal(
    afterLinearSecond.keys.find((key) => key.keyId === 'worker-k2').revokedAt,
    260
  );
  assert.equal(
    afterLinearSecond.keys.find((key) => key.keyId === 'worker-k4').notBefore,
    260
  );
});

test('V5 key rotation rejects authority-signed rotations naming an already-revoked, expired, or not-yet-active predecessor', async () => {
  const ca = await keyPair();
  const revokedWorker = await keyPair();
  const expiredWorker = await keyPair();
  const futureWorker = await keyPair();
  const replacement = await keyPair();

  const keyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'ca',
        keyId: 'ca-root',
        algorithm: 'Ed25519',
        publicKey: ca.publicKey,
        notBefore: 0,
      },
      {
        version: 1,
        principal: 'worker',
        keyId: 'worker-revoked',
        algorithm: 'Ed25519',
        publicKey: revokedWorker.publicKey,
        notBefore: 0,
        revokedAt: 100,
      },
      {
        version: 1,
        principal: 'worker',
        keyId: 'worker-expired',
        algorithm: 'Ed25519',
        publicKey: expiredWorker.publicKey,
        notBefore: 0,
        notAfter: 100,
      },
      {
        version: 1,
        principal: 'worker',
        keyId: 'worker-future',
        algorithm: 'Ed25519',
        publicKey: futureWorker.publicKey,
        notBefore: 300,
      },
    ],
    rotations: [],
  };

  for (const [label, previousKeyId, issuedAt, notBefore] of [
    ['revoked at issuedAt', 'worker-revoked', 100, 100],
    ['revoked before issuedAt', 'worker-revoked', 150, 150],
    ['expired at issuedAt', 'worker-expired', 100, 100],
    ['expired before issuedAt', 'worker-expired', 150, 150],
    ['not yet active at issuedAt', 'worker-future', 150, 350],
  ]) {
    const candidate = await signKnowledgeKeyRotationWithEd25519(
      {
        version: 1,
        kind: 'key-rotation',
        issuer: 'ca',
        issuerKeyId: 'ca-root',
        principal: 'worker',
        previousKeyId,
        keyId: `worker-next-${previousKeyId}-${issuedAt}`,
        algorithm: 'Ed25519',
        publicKey: replacement.publicKey,
        notBefore,
        issuedAt,
        expiresAt: 600,
      },
      ca.pair.privateKey,
      webcrypto
    );

    assert.throws(
      () =>
        verifyKnowledgeKeyRotationV5(keyring, candidate, {
          now: Math.max(issuedAt, 150),
          resolveKey: () => ca.publicKey,
          verifySignature: () => true,
        }),
      /predecessor is invalid/i,
      label
    );
    await assert.rejects(
      () =>
        verifyKnowledgeKeyRotationV5Async(keyring, candidate, {
          now: Math.max(issuedAt, 150),
          resolveKey: () => ca.publicKey,
          verifySignature: async () => true,
        }),
      /predecessor is invalid/i,
      label
    );
    assert.throws(
      () =>
        applyKnowledgeKeyRotationV5(keyring, candidate, {
          now: Math.max(issuedAt, 150),
          resolveKey: () => ca.publicKey,
          verifySignature: () => true,
        }),
      /predecessor is invalid/i,
      label
    );
    await assert.rejects(
      () =>
        applyKnowledgeKeyRotationV5Async(keyring, candidate, {
          now: Math.max(issuedAt, 150),
          resolveKey: () => ca.publicKey,
          verifySignature: async () => true,
        }),
      /predecessor is invalid/i,
      label
    );
    await assert.rejects(
      () =>
        applyKnowledgeKeyRotationWithEd25519(
          keyring,
          candidate,
          Math.max(issuedAt, 150),
          webcrypto
        ),
      /predecessor is invalid/i,
      label
    );
  }
});

test('keyring root, serialization, deserialization, and DurableAuthorityKeyringStoreV5 reject forked predecessor histories', async () => {
  const k1 = await keyPair();
  const k2 = await keyPair();
  const k3 = await keyPair();

  const rotA = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-k1',
      principal: 'root',
      previousKeyId: 'root-k1',
      keyId: 'root-k2',
      algorithm: 'Ed25519',
      publicKey: k2.publicKey,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 500,
    },
    k1.pair.privateKey,
    webcrypto
  );
  const rotB = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-k1',
      principal: 'root',
      previousKeyId: 'root-k1',
      keyId: 'root-k3',
      algorithm: 'Ed25519',
      publicKey: k3.publicKey,
      notBefore: 120,
      issuedAt: 100,
      expiresAt: 500,
    },
    k1.pair.privateKey,
    webcrypto
  );

  const forkedKeyring = {
    version: 1,
    sequence: 2,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-k1',
        algorithm: 'Ed25519',
        publicKey: k1.publicKey,
        notBefore: 0,
        revokedAt: 100,
      },
      {
        version: 1,
        principal: 'root',
        keyId: 'root-k2',
        algorithm: 'Ed25519',
        publicKey: k2.publicKey,
        notBefore: 100,
      },
      {
        version: 1,
        principal: 'root',
        keyId: 'root-k3',
        algorithm: 'Ed25519',
        publicKey: k3.publicKey,
        notBefore: 120,
      },
    ],
    rotations: [rotA, rotB],
  };

  assert.throws(
    () => authorityKeyringRootV1(forkedKeyring),
    /predecessor is already rotated/i
  );
  assert.throws(
    () => serializeAuthorityKeyringV1(forkedKeyring),
    /predecessor is already rotated/i
  );

  const rawForkedCbor = canonicalCbor({
    keys: forkedKeyring.keys.map((key) => ({
      algorithm: key.algorithm,
      keyId: key.keyId,
      notBefore: key.notBefore,
      principal: key.principal,
      publicKey: key.publicKey,
      ...(key.revokedAt === undefined ? {} : { revokedAt: key.revokedAt }),
      version: 1,
    })),
    rotations: [rotA, rotB].map((record) => ({
      algorithm: record.algorithm,
      expiresAt: record.expiresAt,
      issuedAt: record.issuedAt,
      issuer: record.issuer,
      issuerKeyId: record.issuerKeyId,
      keyId: record.keyId,
      kind: record.kind,
      notBefore: record.notBefore,
      previousKeyId: record.previousKeyId,
      principal: record.principal,
      publicKey: record.publicKey,
      signature: record.signature,
      version: 1,
    })),
    sequence: 2,
    version: 1,
  });
  assert.throws(
    () => deserializeAuthorityKeyringV1(rawForkedCbor),
    /predecessor is already rotated/i
  );

  const dir = mkdtempSync(join(tmpdir(), 'knolo-keyring-fork-'));
  try {
    assert.throws(
      () =>
        DurableAuthorityKeyringStoreV5.open(
          join(dir, 'keyring.cbor'),
          forkedKeyring
        ),
      /predecessor is already rotated/i
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
