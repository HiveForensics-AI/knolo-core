import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  authorityEnvelopePayloadV1,
  createKnowledgeImageV5,
  digestBytes,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnowledgeAuthorityEnvelopeWithEd25519,
} from '../dist/index.js';

test('V5 WebCrypto Ed25519 adapter verifies a rotated authority key', async () => {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicKey = new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey));
  const policy = { version: 1, default: 'deny', rules: [{ effect: 'allow', action: 'query', principal: 'alice' }] };
  const image = createKnowledgeImageV5({ policy, objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('alpha'), meta: {} }] });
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
  envelope.signature = new Uint8Array(await webcrypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, authorityEnvelopePayloadV1(envelope)));
  const verified = await verifyKnowledgeAuthorityEnvelopeWithEd25519(image, query, policy, authorization, envelope, {
    keys: [
      { principal: 'root', keyId: 'root-old', publicKey, notBefore: 0, notAfter: 100 },
      { principal: 'root', keyId: 'root-2026', publicKey, notBefore: 100 },
    ],
  }, 150, webcrypto);
  assert.equal(verified.valid, true);
  assert.equal(verified.delegationDepth, 0);

  const expiredKeyEnvelope = { ...envelope, keyId: 'root-old' };
  assert.rejects(() => verifyKnowledgeAuthorityEnvelopeWithEd25519(image, query, policy, authorization, expiredKeyEnvelope, {
    keys: [{ principal: 'root', keyId: 'root-old', publicKey, notBefore: 0, notAfter: 100 }],
  }, 150, webcrypto), /signature verification|failed/i);
});

test('V5 authority envelopes bind the persisted keyring root', async () => {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicKey = new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey));
  const policy = { version: 1, default: 'deny', rules: [{ effect: 'allow', action: 'query', principal: 'alice' }] };
  const image = createKnowledgeImageV5({ policy, objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('alpha'), meta: {} }] });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(image, query, policy, 'alice');
  const keyringRoot = 'sha256-' + '1'.repeat(64);
  const envelope = { version: 1, issuer: 'root', subject: 'alice', authorizationRoot: authorization.authorizationRoot, keyringRoot, issuedAt: 100, expiresAt: 300, algorithm: 'Ed25519', keyId: 'root-2026', delegations: [], signature: new Uint8Array() };
  envelope.signature = new Uint8Array(await webcrypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, authorityEnvelopePayloadV1(envelope)));
  const baseKeyring = { keys: [{ principal: 'root', keyId: 'root-2026', publicKey, notBefore: 0 }], keyringRoot };
  const verified = await verifyKnowledgeAuthorityEnvelopeWithEd25519(image, query, policy, authorization, envelope, baseKeyring, 150, webcrypto);
  assert.equal(verified.keyringRoot, keyringRoot);
  await assert.rejects(() => verifyKnowledgeAuthorityEnvelopeWithEd25519(image, query, policy, authorization, envelope, { ...baseKeyring, keyringRoot: 'sha256-' + '2'.repeat(64) }, 150, webcrypto), /keyring root mismatch/i);
});

test('V5 Ed25519 authority verifier fails closed on omitted keyringRoot, malformed key timestamps, and shadowed duplicate keys', async () => {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicKey = new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey));
  const policy = { version: 1, default: 'deny', rules: [{ effect: 'allow', action: 'query', principal: 'alice' }] };
  const image = createKnowledgeImageV5({ policy, objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('alpha'), meta: {} }] });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(image, query, policy, 'alice');
  const keyringRoot = 'sha256-' + '1'.repeat(64);

  const makeSignedEnvelope = async (overrides = {}) => {
    const env = {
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
      ...overrides,
    };
    env.signature = new Uint8Array(await webcrypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, authorityEnvelopePayloadV1(env)));
    return env;
  };

  const unpinnedEnvelope = await makeSignedEnvelope();
  const pinnedEnvelope = await makeSignedEnvelope({ keyringRoot });
  const noKeyIdEnvelope = await makeSignedEnvelope({ keyringRoot, keyId: undefined });

  // Omitted keyringRoot must fail closed when the keyring pins keyringRoot.
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        unpinnedEnvelope,
        { keyringRoot, keys: [{ principal: 'root', keyId: 'root-2026', publicKey, notBefore: 0 }] },
        150,
        webcrypto
      ),
    /keyring root mismatch/i
  );

  // Malformed key timestamps and inverted windows must fail closed (both with and without keyId).
  const malformedKeyCases = [
    { label: 'revokedAt=NaN', overrides: { revokedAt: Number.NaN }, expected: /keyring revokedAt is malformed/ },
    { label: 'revokedAt=Infinity', overrides: { revokedAt: Number.POSITIVE_INFINITY }, expected: /keyring revokedAt is malformed/ },
    { label: 'revokedAt=-Infinity', overrides: { revokedAt: Number.NEGATIVE_INFINITY }, expected: /keyring revokedAt is malformed/ },
    { label: 'revokedAt=-1', overrides: { revokedAt: -1 }, expected: /keyring revokedAt is malformed/ },
    { label: 'revokedAt=200.5', overrides: { revokedAt: 200.5 }, expected: /keyring revokedAt is malformed/ },
    { label: 'revokedAt=string', overrides: { revokedAt: '999999' }, expected: /keyring revokedAt is malformed/ },
    { label: 'revokedAt=null', overrides: { revokedAt: null }, expected: /keyring revokedAt is malformed/ },
    { label: 'revokedAt=bigint', overrides: { revokedAt: 200n }, expected: /keyring revokedAt is malformed/ },
    { label: 'notBefore=NaN', overrides: { notBefore: Number.NaN }, expected: /keyring notBefore is malformed/ },
    { label: 'notBefore=-Infinity', overrides: { notBefore: Number.NEGATIVE_INFINITY }, expected: /keyring notBefore is malformed/ },
    { label: 'notBefore=-1', overrides: { notBefore: -1 }, expected: /keyring notBefore is malformed/ },
    { label: 'notBefore=50.5', overrides: { notBefore: 50.5 }, expected: /keyring notBefore is malformed/ },
    { label: 'notBefore=string', overrides: { notBefore: '50' }, expected: /keyring notBefore is malformed/ },
    { label: 'notBefore=null', overrides: { notBefore: null }, expected: /keyring notBefore is malformed/ },
    { label: 'notBefore=bigint', overrides: { notBefore: 0n }, expected: /keyring notBefore is malformed/ },
    { label: 'notAfter=NaN', overrides: { notAfter: Number.NaN }, expected: /keyring notAfter is malformed/ },
    { label: 'notAfter=Infinity', overrides: { notAfter: Number.POSITIVE_INFINITY }, expected: /keyring notAfter is malformed/ },
    { label: 'notAfter=-1', overrides: { notAfter: -1 }, expected: /keyring notAfter is malformed/ },
    { label: 'notAfter=250.5', overrides: { notAfter: 250.5 }, expected: /keyring notAfter is malformed/ },
    { label: 'notAfter=string', overrides: { notAfter: '999999' }, expected: /keyring notAfter is malformed/ },
    { label: 'notAfter=null', overrides: { notAfter: null }, expected: /keyring notAfter is malformed/ },
    { label: 'notBefore===notAfter', overrides: { notBefore: 200, notAfter: 200 }, expected: /notBefore must be before notAfter/ },
    { label: 'notBefore>notAfter', overrides: { notBefore: 250, notAfter: 200 }, expected: /notBefore must be before notAfter/ },
  ];

  for (const { label, overrides, expected } of malformedKeyCases) {
    const badKeyring = {
      keyringRoot,
      keys: [{ principal: 'root', keyId: 'root-2026', publicKey, ...overrides }],
    };
    await assert.rejects(
      () => verifyKnowledgeAuthorityEnvelopeWithEd25519(image, query, policy, authorization, pinnedEnvelope, badKeyring, 150, webcrypto),
      expected,
      `expected exact rejection with keyId for ${label}`
    );
    await assert.rejects(
      () => verifyKnowledgeAuthorityEnvelopeWithEd25519(image, query, policy, authorization, noKeyIdEnvelope, badKeyring, 150, webcrypto),
      expected,
      `expected exact rejection without keyId for ${label}`
    );
  }

  // Shadowed duplicate (principal, keyId) with a malformed or revoked sibling must fail closed.
  for (const sibling of [
    { principal: 'root', keyId: 'root-2026', publicKey: new Uint8Array(16) },
    { principal: 'root', keyId: 'root-2026', publicKey, revokedAt: 100 },
  ]) {
    const duplicateKeyring = {
      keyringRoot,
      keys: [{ principal: 'root', keyId: 'root-2026', publicKey }, sibling],
    };
    await assert.rejects(
      () => verifyKnowledgeAuthorityEnvelopeWithEd25519(image, query, policy, authorization, pinnedEnvelope, duplicateKeyring, 150, webcrypto),
      /signature verification failed/i
    );
    await assert.rejects(
      () => verifyKnowledgeAuthorityEnvelopeWithEd25519(image, query, policy, authorization, noKeyIdEnvelope, duplicateKeyring, 150, webcrypto),
      /signature verification failed/i
    );
  }

  // An unrelated principal's malformed entry must not break verification for the targeted principal.
  const isolated = await verifyKnowledgeAuthorityEnvelopeWithEd25519(
    image,
    query,
    policy,
    authorization,
    pinnedEnvelope,
    {
      keyringRoot,
      keys: [
        { principal: 'other', keyId: 'root-2026', publicKey: null, revokedAt: 'bad' },
        { principal: 'root', keyId: 'root-2026', publicKey },
      ],
    },
    150,
    webcrypto
  );
  assert.equal(isolated.valid, true);

  // Without keyId, a rotated principal with one expired and one active distinct keyId still resolves cleanly,
  // whereas two concurrently active keys remain ambiguous and fail closed.
  const rotatedNoKeyId = await verifyKnowledgeAuthorityEnvelopeWithEd25519(
    image,
    query,
    policy,
    authorization,
    noKeyIdEnvelope,
    {
      keyringRoot,
      keys: [
        { principal: 'root', keyId: 'root-old', publicKey, notBefore: 0, notAfter: 100 },
        { principal: 'root', keyId: 'root-2026', publicKey, notBefore: 100 },
      ],
    },
    150,
    webcrypto
  );
  assert.equal(rotatedNoKeyId.valid, true);
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        noKeyIdEnvelope,
        {
          keyringRoot,
          keys: [
            { principal: 'root', keyId: 'root-a', publicKey, notBefore: 0 },
            { principal: 'root', keyId: 'root-b', publicKey, notBefore: 0 },
          ],
        },
        150,
        webcrypto
      ),
    /signature verification failed/i
  );
});

test('digestBytes rejects non-hex, signed, whitespace, and uppercase digests', () => {
  const validHex =
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const bytes = digestBytes(`sha256-${validHex}`);
  assert.equal(bytes.length, 32);
  assert.equal(bytes[0], 0x01);
  assert.equal(bytes[7], 0xef);

  const invalidDigests = [
    `sha256-${'0Z'.repeat(32)}`,
    `sha256-${'-1'.repeat(32)}`,
    `sha256-${'+1'.repeat(32)}`,
    `sha256-${'a!'.repeat(32)}`,
    `sha256-${' 0'.repeat(32)}`,
    `sha256-${'AA'.repeat(32)}`,
    `sha256-${'0'.repeat(63)}`,
    `sha256-${'0'.repeat(65)}`,
    'md5-' + '0'.repeat(64),
  ];
  for (const bad of invalidDigests) {
    assert.throws(() => digestBytes(bad), /Invalid digest/);
  }
  assert.throws(() => digestBytes(null), /Invalid digest/);
});
