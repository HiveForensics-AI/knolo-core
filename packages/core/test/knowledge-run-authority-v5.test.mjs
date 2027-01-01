import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  runAuthorityPayloadV1,
  runAuthorityRootV1,
  signKnowledgeRunAuthorityWithEd25519,
  verifyKnowledgeRunAuthorityV5,
  verifyKnowledgeRunAuthorityV5Async,
  verifyKnowledgeRunAuthorityWithEd25519,
} from '../dist/index.js';

test('V5 run authority binds Ed25519 authorization to the durable run root', async () => {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicKey = new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey));
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('authority'), meta: {} }] });
  const run = createKnowledgeRunV1({ agentId: 'agent', imageStateRoot: image.stateRoot, input: { task: 'run' }, createdAt: 1 });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const unsigned = { version: 1, issuer: 'root', subject: 'agent', runId: run.runId, runRoot: run.runRoot, imageStateRoot: run.imageStateRoot, keyringRoot, issuedAt: 10, expiresAt: 30, algorithm: 'Ed25519', keyId: 'root-1', signature: new Uint8Array() };
  const envelope = await signKnowledgeRunAuthorityWithEd25519(unsigned, pair.privateKey, webcrypto);
  assert.match(runAuthorityRootV1(envelope), /^sha256-[0-9a-f]{64}$/);
  assert.equal(runAuthorityPayloadV1(envelope).length > 0, true);
  const keyring = { keyringRoot, keys: [{ principal: 'root', keyId: 'root-1', publicKey }] };
  const verified = await verifyKnowledgeRunAuthorityWithEd25519(run, envelope, keyring, 20, webcrypto);
  assert.equal(verified.valid, true);
  assert.equal(verified.runRoot, run.runRoot);
  const generic = verifyKnowledgeRunAuthorityV5(run, envelope, { now: 20, expectedKeyringRoot: keyringRoot, resolveKey: () => publicKey, verifySignature: () => true });
  assert.equal(generic.envelopeRoot, verified.envelopeRoot);
});

test('V5 run authority rejects root, keyring, and validity mismatches', async () => {
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('authority'), meta: {} }] });
  const run = createKnowledgeRunV1({ agentId: 'agent', imageStateRoot: image.stateRoot, input: { task: 'run' }, createdAt: 1 });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const envelope = { version: 1, issuer: 'root', subject: 'agent', runId: run.runId, runRoot: run.runRoot, imageStateRoot: run.imageStateRoot, keyringRoot, issuedAt: 10, expiresAt: 30, algorithm: 'test', keyId: 'root-1', signature: Uint8Array.from([1]) };
  const options = { now: 20, expectedKeyringRoot: keyringRoot, resolveKey: () => Uint8Array.from([1]), verifySignature: () => true };
  assert.throws(() => verifyKnowledgeRunAuthorityV5(run, { ...envelope, runRoot: 'sha256-' + 'b'.repeat(64) }, options), /binding/i);
  assert.throws(() => verifyKnowledgeRunAuthorityV5(run, envelope, { ...options, expectedKeyringRoot: 'sha256-' + 'c'.repeat(64) }), /keyring/i);
  assert.throws(() => verifyKnowledgeRunAuthorityV5(run, envelope, { ...options, now: 30 }), /expired|validity/i);
});

test('V5 run authority fails closed on omitted keyringRoot when pinned, malformed key timestamps, and shadowed duplicate keys', async () => {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicKey = new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey));
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('authority'), meta: {} }] });
  const run = createKnowledgeRunV1({ agentId: 'agent', imageStateRoot: image.stateRoot, input: { task: 'run' }, createdAt: 1 });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const unpinnedEnvelope = await signKnowledgeRunAuthorityWithEd25519(
    {
      version: 1,
      issuer: 'root',
      subject: 'agent',
      runId: run.runId,
      runRoot: run.runRoot,
      imageStateRoot: run.imageStateRoot,
      issuedAt: 10,
      expiresAt: 30,
      algorithm: 'Ed25519',
      keyId: 'root-1',
      signature: new Uint8Array(),
    },
    pair.privateKey,
    webcrypto
  );

  // Unpinned keyring still verifies an unpinned envelope.
  const unpinnedResult = await verifyKnowledgeRunAuthorityWithEd25519(
    run,
    unpinnedEnvelope,
    { keys: [{ principal: 'root', keyId: 'root-1', publicKey }] },
    20,
    webcrypto
  );
  assert.equal(unpinnedResult.valid, true);

  // Pinned verifier / keyring must reject an envelope omitting keyringRoot.
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(run, unpinnedEnvelope, {
        now: 20,
        expectedKeyringRoot: keyringRoot,
        resolveKey: () => publicKey,
        verifySignature: () => true,
      }),
    /keyring root mismatch/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityV5Async(run, unpinnedEnvelope, {
        now: 20,
        expectedKeyringRoot: keyringRoot,
        resolveKey: () => publicKey,
        verifySignature: () => true,
      }),
    /keyring root mismatch/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityWithEd25519(
        run,
        unpinnedEnvelope,
        { keyringRoot, keys: [{ principal: 'root', keyId: 'root-1', publicKey }] },
        20,
        webcrypto
      ),
    /keyring root mismatch/i
  );

  // Malformed key timestamps and inverted windows must fail closed.
  const pinnedEnvelope = await signKnowledgeRunAuthorityWithEd25519(
    {
      version: 1,
      issuer: 'root',
      subject: 'agent',
      runId: run.runId,
      runRoot: run.runRoot,
      imageStateRoot: run.imageStateRoot,
      keyringRoot,
      issuedAt: 10,
      expiresAt: 30,
      algorithm: 'Ed25519',
      keyId: 'root-1',
      signature: new Uint8Array(),
    },
    pair.privateKey,
    webcrypto
  );
  for (const [label, overrides, expected] of [
    ['notBefore=-Infinity', { notBefore: Number.NEGATIVE_INFINITY }, /notBefore is malformed/],
    ['notBefore=null', { notBefore: null }, /notBefore is malformed/],
    ['notBefore=-1', { notBefore: -1 }, /notBefore is malformed/],
    ['notBefore=5.5', { notBefore: 5.5 }, /notBefore is malformed/],
    ['notBefore=string', { notBefore: '10' }, /notBefore is malformed/],
    ['notAfter=Infinity', { notAfter: Number.POSITIVE_INFINITY }, /notAfter is malformed/],
    ['notAfter=string', { notAfter: '999999' }, /notAfter is malformed/],
    ['revokedAt=Infinity', { revokedAt: Number.POSITIVE_INFINITY }, /revokedAt is malformed/],
    ['revokedAt=string', { revokedAt: '999999' }, /revokedAt is malformed/],
    ['notBefore>=notAfter', { notBefore: 30, notAfter: 30 }, /notBefore must be before notAfter/],
  ]) {
    await assert.rejects(
      () =>
        verifyKnowledgeRunAuthorityWithEd25519(
          run,
          pinnedEnvelope,
          { keyringRoot, keys: [{ principal: 'root', keyId: 'root-1', publicKey, ...overrides }] },
          20,
          webcrypto
        ),
      expected,
      `expected rejection for ${label}`
    );
  }

  // Shadowed duplicate (principal, keyId) with a revoked or malformed sibling must fail closed.
  for (const sibling of [
    { principal: 'root', keyId: 'root-1', publicKey: new Uint8Array(16) },
    { principal: 'root', keyId: 'root-1', publicKey, revokedAt: 15 },
  ]) {
    await assert.rejects(
      () =>
        verifyKnowledgeRunAuthorityWithEd25519(
          run,
          pinnedEnvelope,
          { keyringRoot, keys: [{ principal: 'root', keyId: 'root-1', publicKey }, sibling] },
          20,
          webcrypto
        ),
      /signature verification failed/i
    );
  }
});

test('V5 run authority requires strict boolean verification, non-empty keys, own envelope fields, and non-negative timestamps', async () => {
  const image = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('authority'), meta: {} }],
  });
  const run = createKnowledgeRunV1({
    agentId: 'agent',
    imageStateRoot: image.stateRoot,
    input: { task: 'run' },
    createdAt: 1,
  });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'agent',
    runId: run.runId,
    runRoot: run.runRoot,
    imageStateRoot: run.imageStateRoot,
    keyringRoot,
    issuedAt: 10,
    expiresAt: 30,
    algorithm: 'test',
    keyId: 'root-1',
    signature: Uint8Array.from([1]),
  };
  const baseOptions = {
    now: 20,
    expectedKeyringRoot: keyringRoot,
    resolveKey: () => Uint8Array.from([1]),
    verifySignature: () => true,
  };

  // Async and sync verifiers returning strict `true` must succeed.
  const asyncVerified = await verifyKnowledgeRunAuthorityV5Async(run, envelope, {
    ...baseOptions,
    verifySignature: async () => true,
  });
  assert.equal(asyncVerified.valid, true);
  assert.equal(asyncVerified.envelopeRoot, runAuthorityRootV1(envelope));

  const syncInAsyncVerified = await verifyKnowledgeRunAuthorityV5Async(run, envelope, {
    ...baseOptions,
    verifySignature: () => true,
  });
  assert.equal(syncInAsyncVerified.valid, true);
  assert.equal(syncInAsyncVerified.envelopeRoot, runAuthorityRootV1(envelope));

  // Mutating the envelope while async verification is pending must not alter the verified result.
  const mutableEnvelope = { ...envelope };
  const snapshotted = await verifyKnowledgeRunAuthorityV5Async(run, mutableEnvelope, {
    ...baseOptions,
    verifySignature: async () => {
      mutableEnvelope.issuer = 'tampered';
      return true;
    },
  });
  assert.equal(snapshotted.issuer, 'root');
  assert.equal(snapshotted.envelopeRoot, runAuthorityRootV1(envelope));

  // Non-boolean truthy return (and Promise on sync path) from verifySignature must fail closed.
  for (const truthy of ['ok', 1, {}, [], Promise.resolve(true)]) {
    assert.throws(
      () => verifyKnowledgeRunAuthorityV5(run, envelope, { ...baseOptions, verifySignature: () => truthy }),
      /signature verification failed/i
    );
  }
  for (const truthy of ['ok', 1, {}, [], false]) {
    await assert.rejects(
      () => verifyKnowledgeRunAuthorityV5Async(run, envelope, { ...baseOptions, verifySignature: async () => truthy }),
      /signature verification failed/i
    );
  }

  // Empty resolved key must fail closed before verifying.
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, envelope, { ...baseOptions, resolveKey: () => new Uint8Array() }),
    /signature verification failed/i
  );
  await assert.rejects(
    () => verifyKnowledgeRunAuthorityV5Async(run, envelope, { ...baseOptions, resolveKey: () => new Uint8Array() }),
    /signature verification failed/i
  );

  // Prototype-inherited envelope fields must fail closed.
  const inheritedEnvelope = Object.create(envelope);
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, inheritedEnvelope, baseOptions),
    /Malformed or expired/i
  );

  // Array envelopes, negative timestamps, and -0 timestamps must fail closed.
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, Object.assign([], envelope), baseOptions),
    /Malformed or expired/i
  );
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, { ...envelope, issuedAt: -5 }, { ...baseOptions, now: -1 }),
    /Malformed or expired/i
  );
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, { ...envelope, issuedAt: -0 }, { ...baseOptions, now: 0 }),
    /Malformed or expired/i
  );
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, { ...envelope, issuedAt: 0 }, { ...baseOptions, now: -0 }),
    /Malformed or expired/i
  );
});

test('run authority payload omits absent keyId and keyringRoot', () => {
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'agent',
    runId: 'run-1',
    runRoot: 'sha256-' + 'b'.repeat(64),
    imageStateRoot: 'sha256-' + 'c'.repeat(64),
    issuedAt: 10,
    expiresAt: 30,
    algorithm: 'Ed25519',
    signature: new Uint8Array(),
  };
  const decoder = new TextDecoder();
  const bare = decoder.decode(runAuthorityPayloadV1(envelope));
  assert.equal(bare.includes('keyId'), false);
  assert.equal(bare.includes('keyringRoot'), false);
  const withKey = decoder.decode(runAuthorityPayloadV1({ ...envelope, keyId: 'root-1', keyringRoot: 'sha256-' + 'a'.repeat(64) }));
  assert.equal(withKey.includes('keyId'), true);
  assert.equal(withKey.includes('keyringRoot'), true);
});

test('V5 run authority calls resolveKey and verifySignature on their own options', async () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('authority'),
        meta: {},
      },
    ],
  });
  const run = createKnowledgeRunV1({
    agentId: 'agent',
    imageStateRoot: image.stateRoot,
    input: { task: 'run' },
    createdAt: 1,
  });
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'agent',
    runId: run.runId,
    runRoot: run.runRoot,
    imageStateRoot: run.imageStateRoot,
    issuedAt: 10,
    expiresAt: 30,
    algorithm: 'test',
    signature: Uint8Array.from([1]),
  };
  const host = {
    now: 20,
    keys: new Map([['root', Uint8Array.from([1])]]),
    verified: 0,
    resolveKey(principal) {
      return this.keys.get(principal);
    },
    verifySignature(_algorithm, key, _message, signature) {
      this.verified += 1;
      return key[0] === signature[0];
    },
  };
  assert.equal(verifyKnowledgeRunAuthorityV5(run, envelope, host).valid, true);
  assert.equal(
    (await verifyKnowledgeRunAuthorityV5Async(run, envelope, host)).valid,
    true
  );
  assert.equal(host.verified, 2);

  // Each callback is read once, and nothing on the function itself is used.
  const reads = [];
  const verifySignature = Object.setPrototypeOf(() => true, null);
  const once = {
    now: 20,
    get resolveKey() {
      reads.push('resolveKey');
      return () => Uint8Array.from([1]);
    },
    get verifySignature() {
      reads.push('verifySignature');
      return verifySignature;
    },
  };
  assert.equal(verifyKnowledgeRunAuthorityV5(run, envelope, once).valid, true);
  assert.deepEqual(reads, ['resolveKey', 'verifySignature']);
});
