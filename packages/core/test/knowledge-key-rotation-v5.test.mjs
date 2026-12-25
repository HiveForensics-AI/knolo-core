import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  applyKnowledgeKeyRotationWithEd25519,
  authorityKeyringRootV1,
  deserializeAuthorityKeyringV1,
  keyRotationRootV1,
  serializeAuthorityKeyringV1,
  applyKnowledgeKeyRotationV5,
  signKnowledgeKeyRotationWithEd25519,
  verifyKnowledgeKeyRotationV5,
  verifyKnowledgeKeyRotationV5Async,
  verifyKnowledgeKeyRotationWithEd25519,
} from '../dist/index.js';
import { DurableAuthorityKeyringStoreV5 } from '../dist/node.js';

const vector = JSON.parse(readFileSync('../../conformance/v5/key-rotation-v1.fixture.json', 'utf8'));

async function keyPair() {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicKey = new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey));
  return { pair, publicKey };
}

function initialKey(publicKey) {
  return { version: 1, principal: 'root', keyId: 'root-old', algorithm: 'Ed25519', publicKey, notBefore: 0 };
}

test('V5 key rotation golden vector matches the canonical roots', () => {
  const key = { ...vector.key, publicKey: Uint8Array.from(Buffer.from(vector.key.publicKeyHex, 'hex')) };
  delete key.publicKeyHex;
  const record = { ...vector.record, publicKey: Uint8Array.from(Buffer.from(vector.record.publicKeyHex, 'hex')), signature: Uint8Array.from(Buffer.from(vector.record.signatureHex, 'hex')) };
  delete record.publicKeyHex;
  delete record.signatureHex;
  const keyring = { version: 1, sequence: 1, keys: [key], rotations: [record] };
  assert.equal(keyRotationRootV1(record), vector.rotationRoot);
  assert.equal(authorityKeyringRootV1(keyring), vector.keyringRoot);
});

test('V5 signed key rotations are canonical, verifiable, and predecessor-aware', async () => {
  const old = await keyPair();
  const next = await keyPair();
  const keyring = { version: 1, sequence: 0, keys: [initialKey(old.publicKey)], rotations: [] };
  const unsigned = {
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
  };
  const record = await signKnowledgeKeyRotationWithEd25519(unsigned, old.pair.privateKey, webcrypto);
  const applied = await applyKnowledgeKeyRotationWithEd25519(keyring, record, 150, webcrypto);
  assert.equal(applied.sequence, 1);
  assert.equal(applied.keys.find((key) => key.keyId === 'root-old').revokedAt, 100);
  assert.equal(applied.keys.find((key) => key.keyId === 'root-2027').notBefore, 100);
  const encoded = serializeAuthorityKeyringV1(applied);
  const decoded = deserializeAuthorityKeyringV1(encoded);
  assert.deepEqual([...encoded], [...serializeAuthorityKeyringV1(decoded)]);
  assert.equal(authorityKeyringRootV1(decoded), authorityKeyringRootV1(applied));
  assert.equal(keyRotationRootV1(record), keyRotationRootV1(decoded.rotations[0]));
  await assert.rejects(() => applyKnowledgeKeyRotationWithEd25519(applied, record, 150, webcrypto), /already present/i);
  const tampered = { ...record, publicKey: new Uint8Array(record.publicKey) };
  tampered.publicKey[0] ^= 1;
  await assert.rejects(() => applyKnowledgeKeyRotationWithEd25519(keyring, tampered, 150, webcrypto), /signature/i);
});

test('Node V5 keyring store persists and reopens a verified rotation', async () => {
  const old = await keyPair();
  const next = await keyPair();
  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-keyring-'));
  const path = join(directory, 'authority.keys.v5');
  try {
    const store = DurableAuthorityKeyringStoreV5.open(path, { version: 1, sequence: 0, keys: [initialKey(old.publicKey)], rotations: [] });
    const record = await signKnowledgeKeyRotationWithEd25519({
      version: 1, kind: 'key-rotation', issuer: 'root', issuerKeyId: 'root-old', principal: 'root', previousKeyId: 'root-old', keyId: 'root-2027', algorithm: 'Ed25519', publicKey: next.publicKey, notBefore: 100, issuedAt: 100, expiresAt: 500,
    }, old.pair.privateKey, webcrypto);
    const beforeFailure = store.snapshot();
    const persist = store.persist;
    store.persist = () => { throw new Error('simulated persistence failure'); };
    await assert.rejects(() => store.appendRotationAsync(record, {
      now: 150,
      resolveKey: (principal, algorithm, keyId) => store.snapshot().keys.find((key) => key.principal === principal && key.algorithm === algorithm && key.keyId === keyId)?.publicKey,
      verifySignature: async (algorithm, key, message, signature) => {
        const publicKey = await webcrypto.subtle.importKey('raw', key, { name: algorithm }, false, ['verify']);
        return webcrypto.subtle.verify({ name: algorithm }, publicKey, signature, message);
      },
    }), /simulated persistence failure/);
    store.persist = persist;
    assert.deepEqual(store.snapshot(), beforeFailure);
    const committed = await store.appendRotationAsync(record, {
      now: 150,
      resolveKey: (principal, algorithm, keyId) => store.snapshot().keys.find((key) => key.principal === principal && key.algorithm === algorithm && key.keyId === keyId)?.publicKey,
      verifySignature: async (algorithm, key, message, signature) => {
        const publicKey = await webcrypto.subtle.importKey('raw', key, { name: algorithm }, false, ['verify']);
        return webcrypto.subtle.verify({ name: algorithm }, publicKey, signature, message);
      },
    });
    assert.equal(committed.sequence, 1);
    const persisted = readFileSync(path);
    store.close();
    const reopened = DurableAuthorityKeyringStoreV5.open(path);
    assert.equal(reopened.root, authorityKeyringRootV1(committed));
    assert.deepEqual([...persisted], [...readFileSync(path)]);
    reopened.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Node V5 keyring store fails closed on corruption and releases its lock', () => {
  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-keyring-corrupt-'));
  const path = join(directory, 'authority.keys.v5');
  try {
    const store = DurableAuthorityKeyringStoreV5.open(path, { version: 1, sequence: 0, keys: [], rotations: [] });
    store.close();
    const corrupted = new Uint8Array(readFileSync(path));
    corrupted[corrupted.length - 1] ^= 1;
    writeFileSync(path, corrupted);
    assert.throws(() => DurableAuthorityKeyringStoreV5.open(path), /canonical|CBOR|keyring/i);
    assert.equal(readdirSync(directory).includes('authority.keys.v5.lock'), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('V5 key rotation rejects revoked or expired issuer keys at verification time', async () => {
  const old = await keyPair();
  const next = await keyPair();
  const rogue = await keyPair();
  const keyring = { version: 1, sequence: 0, keys: [initialKey(old.publicKey)], rotations: [] };
  const initialRotation = await signKnowledgeKeyRotationWithEd25519({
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
  }, old.pair.privateKey, webcrypto);
  const rotatedKeyring = await applyKnowledgeKeyRotationWithEd25519(keyring, initialRotation, 150, webcrypto);

  // Backdated rotation signed by the already-revoked issuer key (revokedAt = 100)
  const backdatedFromRevoked = await signKnowledgeKeyRotationWithEd25519({
    version: 1,
    kind: 'key-rotation',
    issuer: 'root',
    issuerKeyId: 'root-old',
    principal: 'root',
    keyId: 'root-rogue',
    algorithm: 'Ed25519',
    publicKey: rogue.publicKey,
    notBefore: 50,
    issuedAt: 50,
    expiresAt: 500,
  }, old.pair.privateKey, webcrypto);
  assert.throws(
    () => verifyKnowledgeKeyRotationV5(rotatedKeyring, backdatedFromRevoked, {
      now: 150,
      resolveKey: () => old.publicKey,
      verifySignature: () => true,
    }),
    /issuer key is unavailable/i
  );
  assert.throws(
    () => applyKnowledgeKeyRotationV5(rotatedKeyring, backdatedFromRevoked, {
      now: 150,
      resolveKey: () => old.publicKey,
      verifySignature: () => true,
    }),
    /issuer key is unavailable/i
  );
  await assert.rejects(
    () => verifyKnowledgeKeyRotationWithEd25519(rotatedKeyring, backdatedFromRevoked, 150, webcrypto),
    /issuer key is unavailable/i
  );
  await assert.rejects(
    () => applyKnowledgeKeyRotationWithEd25519(rotatedKeyring, backdatedFromRevoked, 150, webcrypto),
    /issuer key is unavailable/i
  );

  // Backdated rotation signed by an issuer key that has expired by now (notAfter = 100)
  const expiredKeyring = {
    version: 1,
    sequence: 0,
    keys: [{ version: 1, principal: 'root', keyId: 'root-exp', algorithm: 'Ed25519', publicKey: old.publicKey, notBefore: 0, notAfter: 100 }],
    rotations: [],
  };
  const backdatedFromExpired = await signKnowledgeKeyRotationWithEd25519({
    version: 1,
    kind: 'key-rotation',
    issuer: 'root',
    issuerKeyId: 'root-exp',
    principal: 'root',
    keyId: 'root-after-expiry',
    algorithm: 'Ed25519',
    publicKey: rogue.publicKey,
    notBefore: 50,
    issuedAt: 50,
    expiresAt: 500,
  }, old.pair.privateKey, webcrypto);
  assert.throws(
    () => verifyKnowledgeKeyRotationV5(expiredKeyring, backdatedFromExpired, {
      now: 150,
      resolveKey: () => old.publicKey,
      verifySignature: () => true,
    }),
    /issuer key is unavailable/i
  );
  await assert.rejects(
    () => applyKnowledgeKeyRotationWithEd25519(expiredKeyring, backdatedFromExpired, 150, webcrypto),
    /issuer key is unavailable/i
  );
});

test('V5 key rotation binds resolved issuer key, rejects duplicate rotations, self-rotation, existing keyId, and negative timestamps', async () => {
  const issuer = await keyPair();
  const attacker = await keyPair();
  const next = await keyPair();
  const keyring = { version: 1, sequence: 0, keys: [initialKey(issuer.publicKey)], rotations: [] };
  const record = await signKnowledgeKeyRotationWithEd25519({
    version: 1,
    kind: 'key-rotation',
    issuer: 'root',
    issuerKeyId: 'root-old',
    principal: 'root',
    previousKeyId: 'root-old',
    keyId: 'root-next',
    algorithm: 'Ed25519',
    publicKey: next.publicKey,
    notBefore: 100,
    issuedAt: 100,
    expiresAt: 500,
  }, issuer.pair.privateKey, webcrypto);

  // 1. Resolved key bytes must match the issuer key committed in keyring.
  assert.throws(
    () => verifyKnowledgeKeyRotationV5(keyring, record, {
      now: 150,
      resolveKey: () => attacker.publicKey,
      verifySignature: () => true,
    }),
    /signature verification failed/i
  );
  await assert.rejects(
    () => verifyKnowledgeKeyRotationV5Async(keyring, record, {
      now: 150,
      resolveKey: () => attacker.publicKey,
      verifySignature: async () => true,
    }),
    /signature verification failed/i
  );
  // Matching issuer key still passes both sync and async.
  verifyKnowledgeKeyRotationV5(keyring, record, {
    now: 150,
    resolveKey: () => issuer.publicKey,
    verifySignature: () => true,
  });
  await verifyKnowledgeKeyRotationV5Async(keyring, record, {
    now: 150,
    resolveKey: () => issuer.publicKey,
    verifySignature: async () => true,
  });

  // 2. Self-rotation and already-existing keyId fail closed during verification.
  assert.throws(
    () => verifyKnowledgeKeyRotationV5(keyring, { ...record, previousKeyId: 'root-next' }, {
      now: 150,
      resolveKey: () => issuer.publicKey,
      verifySignature: () => true,
    }),
    /predecessor/i
  );
  assert.throws(
    () => verifyKnowledgeKeyRotationV5(keyring, { ...record, previousKeyId: undefined, keyId: 'root-old' }, {
      now: 150,
      resolveKey: () => issuer.publicKey,
      verifySignature: () => true,
    }),
    /key ID already exists/i
  );
  await assert.rejects(
    () => verifyKnowledgeKeyRotationV5Async(keyring, { ...record, previousKeyId: undefined, keyId: 'root-old' }, {
      now: 150,
      resolveKey: () => issuer.publicKey,
      verifySignature: async () => true,
    }),
    /key ID already exists/i
  );

  // 3. Duplicate rotations inside a keyring fail closed on root/serialization/deserialization.
  assert.throws(
    () => authorityKeyringRootV1({ version: 1, sequence: 2, keys: keyring.keys, rotations: [record, record] }),
    /duplicate V5 key rotation/i
  );
  assert.throws(
    () => serializeAuthorityKeyringV1({ version: 1, sequence: 2, keys: keyring.keys, rotations: [record, record] }),
    /duplicate V5 key rotation/i
  );

  // 4. Negative timestamps fail closed on keys, rotations, and verification clocks.
  assert.throws(
    () => authorityKeyringRootV1({ version: 1, sequence: 0, keys: [{ ...initialKey(issuer.publicKey), notBefore: -1 }], rotations: [] }),
    /notBefore/i
  );
  assert.throws(
    () => authorityKeyringRootV1({ version: 1, sequence: 0, keys: [{ ...initialKey(issuer.publicKey), revokedAt: -1 }], rotations: [] }),
    /revokedAt/i
  );
  assert.throws(
    () => keyRotationRootV1({ ...record, issuedAt: -10, notBefore: -5, expiresAt: -1 }),
    /rotation time/i
  );
  assert.throws(
    () => verifyKnowledgeKeyRotationV5(keyring, record, {
      now: -1,
      resolveKey: () => issuer.publicKey,
      verifySignature: () => true,
    }),
    /validity window/i
  );
});

test('V5 key rotation verification requires strict boolean true from verifySignature and rejects -0 sequence', async () => {
  const issuer = await keyPair();
  const next = await keyPair();
  const keyring = { version: 1, sequence: 0, keys: [initialKey(issuer.publicKey)], rotations: [] };
  const record = await signKnowledgeKeyRotationWithEd25519({
    version: 1,
    kind: 'key-rotation',
    issuer: 'root',
    issuerKeyId: 'root-old',
    principal: 'root',
    previousKeyId: 'root-old',
    keyId: 'root-strict',
    algorithm: 'Ed25519',
    publicKey: next.publicKey,
    notBefore: 100,
    issuedAt: 100,
    expiresAt: 500,
  }, issuer.pair.privateKey, webcrypto);

  // Sync verifier must reject an async callback (Promise is truthy) and truthy non-booleans.
  for (const verifySignature of [async () => false, async () => true, () => 'false', () => 1, () => ({})]) {
    assert.throws(
      () => verifyKnowledgeKeyRotationV5(keyring, record, {
        now: 150,
        resolveKey: () => issuer.publicKey,
        verifySignature,
      }),
      /signature verification failed/i
    );
  }

  // Async verifier must reject truthy non-boolean resolved values.
  for (const verifySignature of [async () => 'false', async () => 1, async () => ({}), () => 'true']) {
    await assert.rejects(
      () => verifyKnowledgeKeyRotationV5Async(keyring, record, {
        now: 150,
        resolveKey: () => issuer.publicKey,
        verifySignature,
      }),
      /signature verification failed/i
    );
  }

  // Negative-zero sequence is rejected.
  assert.throws(
    () => authorityKeyringRootV1({ version: 1, sequence: -0, keys: [], rotations: [] }),
    /malformed V5 authority keyring/i
  );

  // Strict boolean true still passes both sync and async.
  verifyKnowledgeKeyRotationV5(keyring, record, {
    now: 150,
    resolveKey: () => issuer.publicKey,
    verifySignature: () => true,
  });
  await verifyKnowledgeKeyRotationV5Async(keyring, record, {
    now: 150,
    resolveKey: () => issuer.publicKey,
    verifySignature: async () => true,
  });
});

test('DurableAuthorityKeyringStoreV5.appendRotationAsync refuses to persist after close() or concurrent sequence change', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-keyring-closed-'));
  const filePath = join(dir, 'keyring.cbor');
  try {
    const old = await keyPair();
    const next = await keyPair();
    const second = await keyPair();
    const initial = { version: 1, sequence: 0, keys: [initialKey(old.publicKey)], rotations: [] };
    const record = await signKnowledgeKeyRotationWithEd25519({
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
    }, old.pair.privateKey, webcrypto);
    const secondRecord = await signKnowledgeKeyRotationWithEd25519({
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-old',
      principal: 'root',
      keyId: 'root-2028',
      algorithm: 'Ed25519',
      publicKey: second.publicKey,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 500,
    }, old.pair.privateKey, webcrypto);

    const store = DurableAuthorityKeyringStoreV5.open(filePath, initial);
    const beforeBytes = readFileSync(filePath);
    await assert.rejects(
      () => store.appendRotationAsync(record, {
        now: 150,
        resolveKey: () => old.publicKey,
        verifySignature: async () => {
          store.close();
          return true;
        },
      }),
      /closed/i
    );
    assert.deepEqual(readFileSync(filePath), beforeBytes);

    const concurrentStore = DurableAuthorityKeyringStoreV5.open(filePath, initial);
    try {
      let releaseFirst;
      const firstGate = new Promise((resolve) => {
        releaseFirst = resolve;
      });
      const firstPromise = concurrentStore.appendRotationAsync(record, {
        now: 150,
        resolveKey: () => old.publicKey,
        verifySignature: async () => {
          await firstGate;
          return true;
        },
      });
      const winner = concurrentStore.appendRotation(secondRecord, {
        now: 150,
        resolveKey: () => old.publicKey,
        verifySignature: () => true,
      });
      const winnerBytes = readFileSync(filePath);
      releaseFirst();
      await assert.rejects(() => firstPromise, /changed while rotation verification was pending/i);
      assert.equal(concurrentStore.snapshot().sequence, winner.sequence);
      assert.deepEqual(readFileSync(filePath), winnerBytes);
    } finally {
      concurrentStore.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('V5 key rotation avoids NUL key collisions, tightens future predecessor revocation, and rejects malformed/inherited/overflowing inputs', async () => {
  const issuer = await keyPair();
  const next = await keyPair();
  const keyA = {
    version: 1,
    principal: 'a',
    keyId: 'b\0c',
    algorithm: 'Ed25519',
    publicKey: issuer.publicKey,
    notBefore: 0,
  };
  const keyB = {
    version: 1,
    principal: 'a\0b',
    keyId: 'c',
    algorithm: 'Ed25519',
    publicKey: next.publicKey,
    notBefore: 0,
  };

  // 1. Distinct (principal, keyId) tuples containing NUL must not collide or depend on array order.
  const rootAB = authorityKeyringRootV1({
    version: 1,
    sequence: 0,
    keys: [keyA, keyB],
    rotations: [],
  });
  const rootBA = authorityKeyringRootV1({
    version: 1,
    sequence: 0,
    keys: [keyB, keyA],
    rotations: [],
  });
  assert.equal(rootAB, rootBA);
  const encodedAB = serializeAuthorityKeyringV1({
    version: 1,
    sequence: 0,
    keys: [keyA, keyB],
    rotations: [],
  });
  const decodedAB = deserializeAuthorityKeyringV1(encodedAB);
  assert.equal(authorityKeyringRootV1(decodedAB), rootAB);

  // 2. Rotating a predecessor with a later scheduled revokedAt must tighten revokedAt to record.notBefore.
  const futureRevokedKeyring = {
    version: 1,
    sequence: 0,
    keys: [{ ...initialKey(issuer.publicKey), revokedAt: 500 }],
    rotations: [],
  };
  const rotation = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-old',
      principal: 'root',
      previousKeyId: 'root-old',
      keyId: 'root-tightened',
      algorithm: 'Ed25519',
      publicKey: next.publicKey,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 400,
    },
    issuer.pair.privateKey,
    webcrypto
  );
  const revokedOptions = Proxy.revocable({}, {});
  revokedOptions.revoke();
  assert.throws(
    () => verifyKnowledgeKeyRotationV5(futureRevokedKeyring, rotation, revokedOptions.proxy),
    { message: 'Malformed V5 key rotation verification options.' }
  );

  const tightened = applyKnowledgeKeyRotationV5(futureRevokedKeyring, rotation, {
    now: 150,
    resolveKey: () => issuer.publicKey,
    verifySignature: () => true,
  });
  assert.equal(
    tightened.keys.find((key) => key.keyId === 'root-old').revokedAt,
    100
  );

  // 3. Rejects non-plain objects, sparse arrays, inherited fields, malformed options, and sequence overflow.
  assert.throws(
    () => authorityKeyringRootV1([]),
    /malformed V5 authority keyring/i
  );
  assert.throws(
    () => authorityKeyringRootV1({ version: 1, sequence: 0, keys: [null], rotations: [] }),
    /malformed V5 authority key/i
  );
  assert.throws(
    () => keyRotationRootV1(null),
    /malformed V5 key rotation/i
  );
  const sparseKeys = new Array(1);
  assert.throws(
    () => authorityKeyringRootV1({ version: 1, sequence: 0, keys: sparseKeys, rotations: [] }),
    /malformed V5 authority keyring/i
  );
  const inheritedKeyring = Object.create({
    version: 1,
    sequence: 0,
    keys: [],
    rotations: [],
  });
  assert.throws(
    () => authorityKeyringRootV1(inheritedKeyring),
    /malformed V5 authority keyring/i
  );
  const inheritedKey = Object.create(initialKey(issuer.publicKey));
  assert.throws(
    () => authorityKeyringRootV1({ version: 1, sequence: 0, keys: [inheritedKey], rotations: [] }),
    /malformed V5 authority key/i
  );
  const inheritedRotation = Object.create(rotation);
  assert.throws(
    () => keyRotationRootV1(inheritedRotation),
    /malformed V5 key rotation/i
  );
  assert.throws(
    () =>
      applyKnowledgeKeyRotationV5(null, rotation, {
        now: 150,
        resolveKey: () => issuer.publicKey,
        verifySignature: () => true,
      }),
    /malformed V5 authority keyring/i
  );
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(futureRevokedKeyring, rotation, null),
    /verification options/i
  );
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(
        futureRevokedKeyring,
        rotation,
        Object.create({
          now: 150,
          resolveKey: () => issuer.publicKey,
          verifySignature: () => true,
        })
      ),
    /verification options/i
  );
  assert.throws(
    () =>
      applyKnowledgeKeyRotationV5(
        { ...futureRevokedKeyring, sequence: Number.MAX_SAFE_INTEGER },
        rotation,
        {
          now: 150,
          resolveKey: () => issuer.publicKey,
          verifySignature: () => true,
        }
      ),
    /sequence/i
  );
});

test('V5 keyring validation rejects built-ins even with valid own fields', () => {
  const fields = { version: 1, sequence: 0, keys: [], rotations: [] };
  const plain = Object.assign(Object.create(null), fields);
  assert.equal(authorityKeyringRootV1(plain), authorityKeyringRootV1(fields));

  for (const value of [
    Object.setPrototypeOf(new Error(), null),
    new Date(),
    new Map(),
    new Uint8Array(),
  ]) {
    const keyring = Object.assign(value, fields);
    assert.throws(() => authorityKeyringRootV1(keyring), {
      message: 'Malformed V5 authority keyring.',
    });
  }
});

test('V5 record validation keeps domain errors for revoked proxies', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  const keyring = { version: 1, sequence: 0, keys: [], rotations: [] };
  assert.throws(() => authorityKeyringRootV1(proxy), {
    message: 'Malformed V5 authority keyring.',
  });
  assert.throws(() => authorityKeyringRootV1({ ...keyring, keys: proxy }), {
    message: 'Malformed V5 authority keyring.',
  });
  assert.throws(() => authorityKeyringRootV1({ ...keyring, keys: [proxy] }), {
    message: 'Malformed V5 authority key.',
  });
  assert.throws(() => keyRotationRootV1(proxy), {
    message: 'Malformed V5 key rotation.',
  });
});
