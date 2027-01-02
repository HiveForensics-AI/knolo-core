import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  applyKnowledgeKeyRotationV5,
  authorityKeyringRootV1,
  deserializeAuthorityKeyringV1,
  keyRotationPayloadV1,
  serializeAuthorityKeyringV1,
} from '../dist/index.js';
import { applyKnowledgeKeyRotationV5Async } from '../dist/knowledge_key_rotation_v5.js';
import { DurableAuthorityKeyringStoreV5 } from '../dist/node.js';

function makeFixtures(count) {
  const rootPub = new Uint8Array(32).fill(1);
  const initial = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'issuer',
        keyId: 'root-0',
        algorithm: 'ed25519',
        publicKey: rootPub,
        notBefore: 0,
      },
    ],
    rotations: [],
  };
  const opts = {
    now: 10_000,
    resolveKey: () => rootPub,
    verifySignature: (_alg, _key, payload, sig) =>
      sig.length === 32 && sig[0] === payload[0],
  };
  const records = Array.from({ length: count }, (_, i) => {
    const rec = {
      version: 1,
      kind: 'key-rotation',
      issuer: 'issuer',
      issuerKeyId: 'root-0',
      principal: 'worker',
      ...(i > 0 ? { previousKeyId: `k-${i - 1}` } : {}),
      keyId: `k-${i}`,
      algorithm: 'ed25519',
      publicKey: new Uint8Array(32).fill((i % 250) + 2),
      notBefore: 1000 + i,
      issuedAt: 1000 + i,
      expiresAt: 100_000,
      signature: new Uint8Array(32),
    };
    const payload = keyRotationPayloadV1(rec);
    rec.signature.fill((i % 250) + 1);
    rec.signature[0] = payload[0];
    return rec;
  });
  return { initial, opts, records };
}

test('DurableAuthorityKeyringStoreV5 produces identical roots and bytes across 60 sequential rotations', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-keyring-scale-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const filePath = join(dir, 'keyring.cbor');
  const { initial, opts, records } = makeFixtures(60);

  let mem = initial;
  for (const record of records) {
    mem = applyKnowledgeKeyRotationV5(mem, record, opts);
  }
  const memRoot = authorityKeyringRootV1(mem);
  const memBytes = serializeAuthorityKeyringV1(mem);

  const store = DurableAuthorityKeyringStoreV5.open(filePath, initial);
  try {
    for (const record of records) {
      store.appendRotation(record, opts);
    }
    assert.equal(store.root, memRoot);
    assert.deepEqual(serializeAuthorityKeyringV1(store.snapshot()), memBytes);
    assert.throws(
      () => store.appendRotation(records[0], opts),
      /already present/
    );
    assert.equal(store.snapshot().sequence, 60);
  } finally {
    store.close();
  }

  const reopened = DurableAuthorityKeyringStoreV5.open(filePath);
  try {
    assert.equal(reopened.root, memRoot);
    assert.deepEqual(
      serializeAuthorityKeyringV1(reopened.snapshot()),
      memBytes
    );
    assert.deepEqual(
      deserializeAuthorityKeyringV1(
        serializeAuthorityKeyringV1(reopened.snapshot())
      ),
      deserializeAuthorityKeyringV1(memBytes)
    );
  } finally {
    reopened.close();
  }
});

test('DurableAuthorityKeyringStoreV5.appendRotationAsync keeps state isolated from caller mutation and matches stateless async apply', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-keyring-async-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const filePath = join(dir, 'keyring.cbor');
  const { initial, opts, records } = makeFixtures(40);
  const asyncOpts = {
    ...opts,
    verifySignature: async (alg, key, payload, sig) =>
      opts.verifySignature(alg, key, payload, sig),
  };

  let mem = initial;
  for (const record of records) {
    mem = await applyKnowledgeKeyRotationV5Async(mem, record, asyncOpts);
  }

  const store = DurableAuthorityKeyringStoreV5.open(filePath, initial);
  try {
    for (const record of records) {
      const snap = await store.appendRotationAsync(record, asyncOpts);
      snap.keys[0].publicKey[0] ^= 0xff;
      snap.rotations[0].signature[0] ^= 0xff;
    }
    assert.equal(store.root, authorityKeyringRootV1(mem));
    assert.deepEqual(
      serializeAuthorityKeyringV1(store.snapshot()),
      serializeAuthorityKeyringV1(mem)
    );
  } finally {
    store.close();
  }
});

test('applyKnowledgeKeyRotationV5Async still rejects duplicate rotations and key IDs inserted during await', async () => {
  const { initial, opts, records } = makeFixtures(2);
  const krDupRot = {
    version: 1,
    sequence: 0,
    keys: initial.keys.map((k) => ({
      ...k,
      publicKey: new Uint8Array(k.publicKey),
    })),
    rotations: [],
  };
  await assert.rejects(
    () =>
      applyKnowledgeKeyRotationV5Async(krDupRot, records[0], {
        ...opts,
        verifySignature: async (alg, key, payload, sig) => {
          krDupRot.rotations.push(records[0]);
          return opts.verifySignature(alg, key, payload, sig);
        },
      }),
    /already present/
  );

  const krDupKey = {
    version: 1,
    sequence: 0,
    keys: initial.keys.map((k) => ({
      ...k,
      publicKey: new Uint8Array(k.publicKey),
    })),
    rotations: [],
  };
  await assert.rejects(
    () =>
      applyKnowledgeKeyRotationV5Async(krDupKey, records[0], {
        ...opts,
        verifySignature: async (alg, key, payload, sig) => {
          krDupKey.keys.push({
            version: 1,
            principal: records[0].principal,
            keyId: records[0].keyId,
            algorithm: records[0].algorithm,
            publicKey: new Uint8Array(records[0].publicKey),
            notBefore: records[0].notBefore,
          });
          return opts.verifySignature(alg, key, payload, sig);
        },
      }),
    /key ID already exists/
  );
});

test('predecessor revocation cutoff stays enforced after owned sequential rotations', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-keyring-cutoff-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const filePath = join(dir, 'keyring.cbor');
  const { initial, opts, records } = makeFixtures(5);

  const store = DurableAuthorityKeyringStoreV5.open(filePath, initial);
  try {
    for (const record of records) {
      store.appendRotation(record, opts);
    }
    const snap = store.snapshot();
    for (let i = 0; i < 4; i += 1) {
      const key = snap.keys.find(
        (entry) => entry.principal === 'worker' && entry.keyId === `k-${i}`
      );
      assert.equal(key?.revokedAt, 1000 + i + 1);
    }
  } finally {
    store.close();
  }
});

test('async rotation snapshots record before await so caller mutation cannot desync cached root or persisted keyring', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-keyring-async-mut-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const filePath = join(dir, 'keyring.cbor');
  const { initial, opts, records } = makeFixtures(2);

  // Owned store path (applyOwnedKnowledgeKeyRotationV5Async)
  const store = DurableAuthorityKeyringStoreV5.open(filePath, initial);
  try {
    const rec = {
      ...records[0],
      publicKey: new Uint8Array(records[0].publicKey),
      signature: new Uint8Array(records[0].signature),
    };
    const origKeyId = rec.keyId;
    const origSig0 = rec.signature[0];
    const origPub0 = rec.publicKey[0];

    await store.appendRotationAsync(rec, {
      ...opts,
      verifySignature: async (alg, key, payload, sig) => {
        const ok = opts.verifySignature(alg, key, payload, sig);
        rec.keyId = 'tampered-after-verify';
        rec.signature[0] ^= 0xff;
        rec.publicKey[0] ^= 0xff;
        return ok;
      },
    });

    const snap = store.snapshot();
    const expectedRoot = store.root;
    assert.equal(expectedRoot, authorityKeyringRootV1(snap));
    assert.equal(snap.rotations[0].keyId, origKeyId);
    assert.equal(snap.rotations[0].signature[0], origSig0);
    assert.equal(snap.rotations[0].publicKey[0], origPub0);
    store.close();

    const reopened = DurableAuthorityKeyringStoreV5.open(filePath);
    try {
      assert.equal(reopened.root, expectedRoot);
      assert.equal(reopened.snapshot().rotations[0].keyId, origKeyId);
    } finally {
      reopened.close();
    }
  } finally {
    store.close();
  }

  // Pure async path (applyKnowledgeKeyRotationV5Async)
  const rec2 = {
    ...records[0],
    publicKey: new Uint8Array(records[0].publicKey),
    signature: new Uint8Array(records[0].signature),
  };
  const origKeyId2 = rec2.keyId;
  const origSig2 = rec2.signature[0];
  const next = await applyKnowledgeKeyRotationV5Async(initial, rec2, {
    ...opts,
    verifySignature: async (alg, key, payload, sig) => {
      const ok = opts.verifySignature(alg, key, payload, sig);
      rec2.keyId = 'tampered-pure';
      rec2.signature[0] ^= 0xff;
      return ok;
    },
  });
  assert.equal(next.rotations[0].keyId, origKeyId2);
  assert.equal(next.rotations[0].signature[0], origSig2);
});

test('validateKeyringAndIndex fails closed on revoked Proxy keyring, keys, or rotations without throwing TypeError', () => {
  const { proxy: revoked, revoke } = Proxy.revocable([], {});
  revoke();
  const nonTypeError = (err) =>
    err instanceof Error &&
    !(err instanceof TypeError) &&
    /Malformed V5 authority keyring/.test(err.message);

  assert.throws(() => authorityKeyringRootV1(revoked), nonTypeError);
  assert.throws(
    () =>
      authorityKeyringRootV1({
        version: 1,
        sequence: 0,
        keys: revoked,
        rotations: [],
      }),
    nonTypeError
  );
  assert.throws(
    () =>
      serializeAuthorityKeyringV1({
        version: 1,
        sequence: 0,
        keys: [],
        rotations: revoked,
      }),
    nonTypeError
  );
});
