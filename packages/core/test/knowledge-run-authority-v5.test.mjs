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

  // Non-boolean truthy return from verifySignature must fail closed in sync and async paths.
  for (const truthy of ['ok', 1, {}, []]) {
    assert.throws(
      () => verifyKnowledgeRunAuthorityV5(run, envelope, { ...baseOptions, verifySignature: () => truthy }),
      /signature verification failed/i
    );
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

  // Array envelopes and negative timestamps must fail closed.
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, Object.assign([], envelope), baseOptions),
    /Malformed or expired/i
  );
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, { ...envelope, issuedAt: -5 }, { ...baseOptions, now: -1 }),
    /Malformed or expired/i
  );
});
