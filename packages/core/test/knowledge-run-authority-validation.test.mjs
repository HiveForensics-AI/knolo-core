import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  runAuthorityRootV1,
  verifyKnowledgeRunAuthorityV5,
  verifyKnowledgeRunAuthorityV5Async,
} from '../dist/index.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('run-authority'),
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
  const keyringRoot = `sha256-${'a'.repeat(64)}`;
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
    algorithm: 'Ed25519',
    keyId: 'root-1',
    signature: Uint8Array.from([1, 2, 3, 4]),
  };
  const options = {
    now: 20,
    expectedKeyringRoot: keyringRoot,
    resolveKey: () => Uint8Array.from([9, 8, 7, 6]),
    verifySignature: () => true,
  };
  return { run, keyringRoot, envelope, options };
}

test('verifyKnowledgeRunAuthorityV5(Async) validates options shape, expectedKeyringRoot digest, and own properties', async () => {
  const { run, envelope, options } = makeFixture();

  for (const badOpts of [
    null,
    undefined,
    [],
    { ...options, resolveKey: null },
    { ...options, verifySignature: null },
    { ...options, expectedKeyringRoot: 'not-a-digest' },
    Object.create(options),
  ]) {
    assert.throws(
      () => verifyKnowledgeRunAuthorityV5(run, envelope, badOpts),
      /options/i
    );
    await assert.rejects(
      () => verifyKnowledgeRunAuthorityV5Async(run, envelope, badOpts),
      /options/i
    );
  }

  // Inherited expectedKeyringRoot on Object.prototype must be ignored when not an own property.
  const unpinnedEnv = { ...envelope };
  delete unpinnedEnv.keyringRoot;
  Object.defineProperty(Object.prototype, 'expectedKeyringRoot', {
    value: envelope.keyringRoot,
    configurable: true,
  });
  try {
    assert.equal(
      verifyKnowledgeRunAuthorityV5(run, unpinnedEnv, {
        now: 20,
        resolveKey: options.resolveKey,
        verifySignature: options.verifySignature,
      }).valid,
      true
    );
    assert.equal(
      (
        await verifyKnowledgeRunAuthorityV5Async(run, unpinnedEnv, {
          now: 20,
          resolveKey: options.resolveKey,
          verifySignature: async () => true,
        })
      ).valid,
      true
    );
  } finally {
    delete Object.prototype.expectedKeyringRoot;
  }
});

test('verifyKnowledgeRunAuthorityV5(Async) rejects whitespace-only issuer, subject, algorithm, and keyId', async () => {
  const { run, envelope, options } = makeFixture();

  for (const badEnv of [
    { ...envelope, issuer: '   ' },
    { ...envelope, subject: '\t' },
    { ...envelope, algorithm: '  ' },
    { ...envelope, keyId: '   ' },
  ]) {
    assert.throws(
      () => verifyKnowledgeRunAuthorityV5(run, badEnv, options),
      /malformed|expired/i
    );
    await assert.rejects(
      () => verifyKnowledgeRunAuthorityV5Async(run, badEnv, options),
      /malformed|expired/i
    );
  }
});

test('verifyKnowledgeRunAuthorityV5(Async) snapshots envelope and copies signature/key before resolveKey and verifySignature', async () => {
  const { run, envelope, options } = makeFixture();

  // 1. Mutation during resolveKey must not bypass binding checks or alter returned result.
  const mutableSync = {
    ...envelope,
    signature: Uint8Array.from([1, 2, 3, 4]),
  };
  const expectedSyncRoot = runAuthorityRootV1(mutableSync);
  const syncRes = verifyKnowledgeRunAuthorityV5(run, mutableSync, {
    ...options,
    resolveKey: () => {
      mutableSync.issuer = 'forged-issuer';
      mutableSync.subject = 'forged-subject';
      mutableSync.runRoot = `sha256-${'f'.repeat(64)}`;
      mutableSync.signature[0] ^= 0xff;
      return Uint8Array.from([9, 8, 7, 6]);
    },
    verifySignature: (_alg, _key, _payload, sig) => {
      assert.deepEqual(sig, Uint8Array.from([1, 2, 3, 4]));
      return true;
    },
  });
  assert.equal(syncRes.issuer, 'root');
  assert.equal(syncRes.subject, 'agent');
  assert.equal(syncRes.runRoot, run.runRoot);
  assert.equal(syncRes.envelopeRoot, expectedSyncRoot);

  // 2. In-place signature/key mutation during async verifySignature must not diverge from envelopeRoot or mutate caller buffers.
  const callerSig = Uint8Array.from([1, 2, 3, 4]);
  const callerKey = Uint8Array.from([9, 8, 7, 6]);
  const mutableAsync = {
    ...envelope,
    signature: callerSig,
  };
  const expectedAsyncRoot = runAuthorityRootV1(mutableAsync);
  const asyncRes = await verifyKnowledgeRunAuthorityV5Async(run, mutableAsync, {
    ...options,
    resolveKey: () => callerKey,
    verifySignature: async (_alg, key, _payload, sig) => {
      // Caller mutates external buffers before async verifier reads them.
      callerSig[0] ^= 0xff;
      callerKey[0] ^= 0xff;
      await Promise.resolve();
      // Verifier must still observe the snapshotted signature and key bytes.
      assert.deepEqual(sig, Uint8Array.from([1, 2, 3, 4]));
      assert.deepEqual(key, Uint8Array.from([9, 8, 7, 6]));
      // Verifier mutating its copies must not corrupt subsequent snapshot state.
      sig[1] ^= 0xff;
      key[1] ^= 0xff;
      return true;
    },
  });
  assert.equal(asyncRes.valid, true);
  assert.equal(asyncRes.issuer, 'root');
  assert.equal(asyncRes.subject, 'agent');
  assert.equal(asyncRes.runRoot, run.runRoot);
  assert.equal(asyncRes.envelopeRoot, expectedAsyncRoot);
  assert.deepEqual(callerSig, Uint8Array.from([1 ^ 0xff, 2, 3, 4]));
  assert.deepEqual(callerKey, Uint8Array.from([9 ^ 0xff, 8, 7, 6]));
});
