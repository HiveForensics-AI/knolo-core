import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
import {
  applyKnowledgeKeyRotationWithEd25519,
  authorityEnvelopePayloadV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncSummaryV1,
  describeKnowledgeExchangeArtifactV1,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeKeyRotationWithEd25519,
  signKnowledgeSyncRequestWithEd25519,
  verifyKnowledgeAuthorityEnvelopeWithEd25519,
  verifyKnowledgeExchangeOfferWithEd25519,
  verifyKnowledgeKeyRotationWithEd25519,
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

test('explicit malformed cryptoLike fails closed instead of falling back to globalThis.crypto.subtle', async () => {
  const { pair, publicKey } = await makeKeyPair();
  const unsigned = {
    version: 1,
    kind: 'key-rotation',
    issuer: 'root',
    issuerKeyId: 'root-old',
    principal: 'root',
    previousKeyId: 'root-old',
    keyId: 'root-next',
    algorithm: 'Ed25519',
    publicKey,
    notBefore: 100,
    issuedAt: 100,
    expiresAt: 500,
  };
  for (const badCrypto of [null, {}, { subtle: null }, { subtle: undefined }]) {
    await assert.rejects(
      () => signKnowledgeKeyRotationWithEd25519(unsigned, pair.privateKey, badCrypto),
      /SubtleCrypto is unavailable/
    );
  }
});

test('key rotation Ed25519 helpers reject non-32-byte or detached publicKey and snapshot before async await', async () => {
  const old = await makeKeyPair();
  const next = await makeKeyPair();

  const shortKeyRecord = {
    version: 1,
    kind: 'key-rotation',
    issuer: 'root',
    issuerKeyId: 'root-old',
    principal: 'root',
    previousKeyId: 'root-old',
    keyId: 'root-next',
    algorithm: 'Ed25519',
    publicKey: new Uint8Array([1, 2, 3]),
    notBefore: 100,
    issuedAt: 100,
    expiresAt: 500,
  };
  await assert.rejects(
    () => signKnowledgeKeyRotationWithEd25519(shortKeyRecord, old.pair.privateKey, webcrypto),
    /32-byte Uint8Array/
  );

  const detachedBuf = next.publicKey.slice().buffer;
  const detachedView = new Uint8Array(detachedBuf);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  await assert.rejects(
    () =>
      signKnowledgeKeyRotationWithEd25519(
        { ...shortKeyRecord, publicKey: detachedView },
        old.pair.privateKey,
        webcrypto
      ),
    /detached|32-byte/
  );

  // Mid-sign mutation of caller input must not leak into returned signed record.
  const mutableUnsigned = {
    ...shortKeyRecord,
    publicKey: new Uint8Array(next.publicKey),
  };
  const mutatingCrypto = {
    subtle: {
      async sign(alg, key, data) {
        const sig = await webcrypto.subtle.sign(alg, key, data);
        mutableUnsigned.keyId = 'tampered-after-sign';
        mutableUnsigned.publicKey[0] ^= 0xff;
        return sig;
      },
    },
  };
  const signed = await signKnowledgeKeyRotationWithEd25519(
    mutableUnsigned,
    old.pair.privateKey,
    mutatingCrypto
  );
  assert.equal(signed.keyId, 'root-next');
  assert.deepEqual(signed.publicKey, next.publicKey);

  // Mid-verify mutation of caller keyring must not leak into returned verified keyring.
  const keyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-old',
        algorithm: 'Ed25519',
        publicKey: new Uint8Array(old.publicKey),
        notBefore: 0,
      },
    ],
    rotations: [],
  };
  const verifyMutatingCrypto = {
    subtle: {
      importKey: (...args) => webcrypto.subtle.importKey(...args),
      async verify(alg, key, sig, msg) {
        const ok = await webcrypto.subtle.verify(alg, key, sig, msg);
        keyring.sequence = 999;
        keyring.keys[0].publicKey[0] ^= 0xff;
        return ok;
      },
    },
  };
  const verified = await verifyKnowledgeKeyRotationWithEd25519(
    keyring,
    signed,
    150,
    verifyMutatingCrypto
  );
  assert.equal(verified.sequence, 0);
  assert.deepEqual(verified.keys[0].publicKey, old.publicKey);

  // Valid apply still works cleanly.
  const freshKeyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-old',
        algorithm: 'Ed25519',
        publicKey: new Uint8Array(old.publicKey),
        notBefore: 0,
      },
    ],
    rotations: [],
  };
  const applied = await applyKnowledgeKeyRotationWithEd25519(
    freshKeyring,
    signed,
    150,
    webcrypto
  );
  assert.equal(applied.sequence, 1);
});

test('authority and exchange verifiers snapshot once to stop getter TOCTOU, reject -0/sparse/inherited/detached keys, and accept cross-realm Uint8Array', async () => {
  const { pair, publicKey } = await makeKeyPair();
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('alpha'), meta: {} }],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(image, query, policy, 'alice');
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authorization.authorizationRoot,
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    delegations: [],
    signature: new Uint8Array(),
  };
  envelope.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      authorityEnvelopePayloadV1(envelope)
    )
  );

  // Cross-realm Uint8Array publicKey works cleanly.
  const foreignPub = vm.runInNewContext('new Uint8Array(src)', { src: publicKey });
  const crossRealmVerified = await verifyKnowledgeAuthorityEnvelopeWithEd25519(
    image,
    query,
    policy,
    authorization,
    envelope,
    { keys: [{ principal: 'root', keyId: 'root-2026', publicKey: foreignPub, notBefore: 0 }] },
    150,
    webcrypto
  );
  assert.equal(crossRealmVerified.valid, true);

  // Getter TOCTOU on revokedAt: first read is 100 (revoked), second read would be undefined.
  // Because keyring is snapshotted once, revokedAt=100 is captured and verification fails closed.
  let revokedReads = 0;
  const toctouKey = {
    principal: 'root',
    keyId: 'root-2026',
    publicKey,
    get revokedAt() {
      revokedReads += 1;
      return revokedReads === 1 ? 100 : undefined;
    },
  };
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        envelope,
        { keys: [toctouKey] },
        150,
        webcrypto
      ),
    /signature verification failed/i
  );
  assert.equal(revokedReads, 1);

  // Negative zero (-0) timestamp is rejected.
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        envelope,
        { keys: [{ principal: 'root', keyId: 'root-2026', publicKey, notBefore: -0 }] },
        150,
        webcrypto
      ),
    /keyring notBefore is malformed/
  );

  // Sparse keys array fails closed.
  const sparseKeys = [];
  sparseKeys[1] = { principal: 'root', keyId: 'root-2026', publicKey };
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        envelope,
        { keys: sparseKeys },
        150,
        webcrypto
      ),
    /signature verification failed/i
  );

  // Inherited keyring keys fails closed.
  const inheritedKeyring = Object.create({
    keys: [{ principal: 'root', keyId: 'root-2026', publicKey }],
  });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        envelope,
        inheritedKeyring,
        150,
        webcrypto
      ),
    /signature verification failed/i
  );

  // Detached publicKey fails closed cleanly without raw TypeError.
  const detachedKeyBuf = publicKey.slice().buffer;
  const detachedKeyView = new Uint8Array(detachedKeyBuf);
  structuredClone(detachedKeyBuf, { transfer: [detachedKeyBuf] });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        envelope,
        { keys: [{ principal: 'root', keyId: 'root-2026', publicKey: detachedKeyView }] },
        150,
        webcrypto
      ),
    /signature verification failed/i
  );
});

test('sync and exchange signers snapshot inputs before async sign so mid-sign mutation cannot desync signed fields', async () => {
  const { pair, publicKey } = await makeKeyPair();
  const image = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }],
  });
  const summary = createKnowledgeSyncSummaryV1(image, 'sha256-' + 'a'.repeat(64));
  const req = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'agent-a',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'k1',
    keyringRoot: summary.keyringRoot,
    nonce: Uint8Array.from([1, 2, 3, 4]),
    issuedAt: 100,
    expiresAt: 300,
  });
  const mutatingCrypto = {
    subtle: {
      async sign(alg, key, data) {
        const sig = await webcrypto.subtle.sign(alg, key, data);
        req.sender = 'tampered-sender';
        return sig;
      },
    },
  };
  const signedReq = await signKnowledgeSyncRequestWithEd25519(
    req,
    pair.privateKey,
    mutatingCrypto
  );
  assert.equal(signedReq.sender, 'agent-a');
  await verifyKnowledgeSyncRequestWithEd25519(
    signedReq,
    {
      keyringRoot: summary.keyringRoot,
      keys: [{ principal: 'agent-a', keyId: 'k1', publicKey, notBefore: 0 }],
    },
    150,
    webcrypto
  );

  const described = describeKnowledgeExchangeArtifactV1(image.bytes);
  const offer = createKnowledgeExchangeOfferV1({
    sender: 'agent-a',
    recipient: 'agent-b',
    artifactKind: 'knowledge-image',
    sha256: described.sha256,
    stateRoot: described.stateRoot,
    sizeBytes: described.sizeBytes,
    algorithm: 'Ed25519',
    keyId: 'k1',
    nonce: Uint8Array.from([5, 6, 7, 8]),
    issuedAt: 100,
    expiresAt: 300,
  });
  const offerMutatingCrypto = {
    subtle: {
      async sign(alg, key, data) {
        const sig = await webcrypto.subtle.sign(alg, key, data);
        offer.recipient = 'evil-agent';
        return sig;
      },
    },
  };
  const signedOffer = await signKnowledgeExchangeOfferWithEd25519(
    offer,
    pair.privateKey,
    offerMutatingCrypto
  );
  assert.equal(signedOffer.recipient, 'agent-b');
  await verifyKnowledgeExchangeOfferWithEd25519(
    signedOffer,
    { keys: [{ principal: 'agent-a', keyId: 'k1', publicKey, notBefore: 0 }] },
    150,
    webcrypto,
    'agent-b'
  );
});
