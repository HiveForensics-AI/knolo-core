import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  applyKnowledgeKeyRotationV5,
  applyKnowledgeKeyRotationWithEd25519,
  signKnowledgeKeyRotationWithEd25519,
  verifyKnowledgeKeyRotationV5,
  verifyKnowledgeKeyRotationV5Async,
  verifyKnowledgeKeyRotationWithEd25519,
} from '../dist/index.js';
import { applyKnowledgeKeyRotationV5Async } from '../dist/knowledge_key_rotation_v5.js';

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

test('cross-principal key rotation fails closed by default across sync, async, and Ed25519 verifiers', async () => {
  const root = await keyPair();
  const alice = await keyPair();
  const hijacked = await keyPair();

  const keyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-k1',
        algorithm: 'Ed25519',
        publicKey: root.publicKey,
        notBefore: 0,
      },
      {
        version: 1,
        principal: 'alice',
        keyId: 'alice-k1',
        algorithm: 'Ed25519',
        publicKey: alice.publicKey,
        notBefore: 0,
      },
    ],
    rotations: [],
  };

  // Unprivileged principal `alice` signs a cryptographically valid rotation
  // attempting to revoke `root-k1` and register a rogue key under `root`.
  const takeover = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'alice',
      issuerKeyId: 'alice-k1',
      principal: 'root',
      previousKeyId: 'root-k1',
      keyId: 'root-hijacked',
      algorithm: 'Ed25519',
      publicKey: hijacked.publicKey,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 500,
    },
    alice.pair.privateKey,
    webcrypto
  );

  const syncOptions = {
    now: 150,
    resolveKey: (principal, _algorithm, keyId) =>
      keyring.keys.find(
        (key) => key.principal === principal && key.keyId === keyId
      )?.publicKey,
    verifySignature: () => true,
  };
  const asyncOptions = {
    ...syncOptions,
    verifySignature: async () => true,
  };

  assert.throws(
    () => verifyKnowledgeKeyRotationV5(keyring, takeover, syncOptions),
    /issuer is not authorized for this principal/i
  );
  assert.throws(
    () => applyKnowledgeKeyRotationV5(keyring, takeover, syncOptions),
    /issuer is not authorized for this principal/i
  );
  await assert.rejects(
    () => verifyKnowledgeKeyRotationV5Async(keyring, takeover, asyncOptions),
    /issuer is not authorized for this principal/i
  );
  await assert.rejects(
    () => applyKnowledgeKeyRotationV5Async(keyring, takeover, asyncOptions),
    /issuer is not authorized for this principal/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeKeyRotationWithEd25519(keyring, takeover, 150, webcrypto),
    /issuer is not authorized for this principal/i
  );
  await assert.rejects(
    () =>
      applyKnowledgeKeyRotationWithEd25519(keyring, takeover, 150, webcrypto),
    /issuer is not authorized for this principal/i
  );

  // Keyring remains intact and root-k1 is not revoked.
  assert.equal(
    keyring.keys.find((key) => key.keyId === 'root-k1').revokedAt,
    undefined
  );
  assert.equal(
    keyring.keys.some((key) => key.keyId === 'root-hijacked'),
    false
  );
});

test('explicit authorizedIssuers allowlist permits delegated rotation only for listed issuers and rejects malformed allowlists', async () => {
  const root = await keyPair();
  const alice = await keyPair();
  const aliceNext = await keyPair();
  const hijacked = await keyPair();

  const keyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-k1',
        algorithm: 'Ed25519',
        publicKey: root.publicKey,
        notBefore: 0,
      },
      {
        version: 1,
        principal: 'alice',
        keyId: 'alice-k1',
        algorithm: 'Ed25519',
        publicKey: alice.publicKey,
        notBefore: 0,
      },
    ],
    rotations: [],
  };

  const delegated = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-k1',
      principal: 'alice',
      previousKeyId: 'alice-k1',
      keyId: 'alice-k2',
      algorithm: 'Ed25519',
      publicKey: aliceNext.publicKey,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 500,
    },
    root.pair.privateKey,
    webcrypto
  );

  const resolveKey = (principal, _algorithm, keyId) =>
    keyring.keys.find(
      (key) => key.principal === principal && key.keyId === keyId
    )?.publicKey;

  // Without authorizedIssuers, even root rotating alice fails closed.
  assert.throws(
    () =>
      applyKnowledgeKeyRotationV5(keyring, delegated, {
        now: 150,
        resolveKey,
        verifySignature: () => true,
      }),
    /issuer is not authorized for this principal/i
  );

  // With authorizedIssuers: ['root'], root can rotate alice's key.
  const rotated = applyKnowledgeKeyRotationV5(keyring, delegated, {
    now: 150,
    resolveKey,
    verifySignature: () => true,
    authorizedIssuers: ['root'],
  });
  assert.equal(rotated.sequence, 1);
  assert.equal(
    rotated.keys.find((key) => key.keyId === 'alice-k1').revokedAt,
    100
  );
  assert.equal(
    rotated.keys.some(
      (key) => key.principal === 'alice' && key.keyId === 'alice-k2'
    ),
    true
  );

  // Unlisted issuer `alice` still cannot rotate `root`.
  const takeover = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'alice',
      issuerKeyId: 'alice-k1',
      principal: 'root',
      previousKeyId: 'root-k1',
      keyId: 'root-hijacked',
      algorithm: 'Ed25519',
      publicKey: hijacked.publicKey,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 500,
    },
    alice.pair.privateKey,
    webcrypto
  );
  assert.throws(
    () =>
      verifyKnowledgeKeyRotationV5(keyring, takeover, {
        now: 150,
        resolveKey,
        verifySignature: () => true,
        authorizedIssuers: ['root'],
      }),
    /issuer is not authorized for this principal/i
  );

  // Malformed authorizedIssuers fail closed.
  const sparse = new Array(1);
  const { proxy: revokedAllowlist, revoke } = Proxy.revocable(['root'], {});
  revoke();
  const throwingLengthProxy = new Proxy(['root'], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new RangeError('boom length');
      return Reflect.get(target, prop, receiver);
    },
  });
  const throwingEntryProxy = new Proxy(['root'], {
    get(target, prop, receiver) {
      if (prop === '0') throw new RangeError('boom entry');
      return Reflect.get(target, prop, receiver);
    },
  });
  const throwingHasOwnProxy = new Proxy(['root'], {
    getOwnPropertyDescriptor() {
      throw new RangeError('boom descriptor');
    },
  });
  for (const bad of [
    'root',
    [123],
    [''],
    sparse,
    revokedAllowlist,
    throwingLengthProxy,
    throwingEntryProxy,
    throwingHasOwnProxy,
  ]) {
    assert.throws(
      () =>
        verifyKnowledgeKeyRotationV5(keyring, delegated, {
          now: 150,
          resolveKey,
          verifySignature: () => true,
          authorizedIssuers: bad,
        }),
      /Malformed V5 key rotation authorizedIssuers/i
    );
  }

  // Throwing getter on options.authorizedIssuers fails closed as well.
  const hostileOptions = {
    now: 150,
    resolveKey,
    verifySignature: () => true,
    get authorizedIssuers() {
      throw new RangeError('boom getter');
    },
  };
  assert.throws(
    () => verifyKnowledgeKeyRotationV5(keyring, delegated, hostileOptions),
    /Malformed V5 key rotation authorizedIssuers/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeKeyRotationV5Async(keyring, delegated, {
        now: 150,
        resolveKey,
        verifySignature: async () => true,
        get authorizedIssuers() {
          throw new RangeError('boom getter');
        },
      }),
    /Malformed V5 key rotation authorizedIssuers/i
  );
});
