import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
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

test('verifyKnowledgeRunAuthorityV5(Async) and runAuthorityRootV1 accept cross-realm Uint8Array, reject detached buffers, and prevent getter TOCTOU on run/envelope/options', async () => {
  const { run, envelope, options } = makeFixture();
  const realmSig = vm.runInNewContext('new Uint8Array([1, 2, 3, 4])');
  const realmKey = vm.runInNewContext('new Uint8Array([9, 8, 7, 6])');
  assert.equal(realmSig instanceof Uint8Array, false);
  assert.equal(realmKey instanceof Uint8Array, false);

  const realmEnvelope = { ...envelope, signature: realmSig };
  const expectedRoot = runAuthorityRootV1(envelope);
  assert.equal(runAuthorityRootV1(realmEnvelope), expectedRoot);

  const syncRealmRes = verifyKnowledgeRunAuthorityV5(run, realmEnvelope, {
    ...options,
    resolveKey: () => realmKey,
  });
  assert.equal(syncRealmRes.envelopeRoot, expectedRoot);

  const asyncRealmRes = await verifyKnowledgeRunAuthorityV5Async(
    run,
    realmEnvelope,
    {
      ...options,
      resolveKey: () => realmKey,
      verifySignature: async () => true,
    }
  );
  assert.equal(asyncRealmRes.envelopeRoot, expectedRoot);

  // Detached ArrayBuffer views must fail closed.
  const detachedSigBuf = new Uint8Array([1, 2, 3, 4]);
  structuredClone(detachedSigBuf.buffer, { transfer: [detachedSigBuf.buffer] });
  assert.equal(detachedSigBuf.buffer.byteLength, 0);
  assert.throws(
    () => runAuthorityRootV1({ ...envelope, signature: detachedSigBuf }),
    /Malformed or expired/
  );
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(
        run,
        { ...envelope, signature: detachedSigBuf },
        options
      ),
    /Malformed or expired/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityV5Async(
        run,
        { ...envelope, signature: detachedSigBuf },
        options
      ),
    /Malformed or expired/
  );

  const detachedKeyBuf = new Uint8Array([9, 8, 7, 6]);
  structuredClone(detachedKeyBuf.buffer, { transfer: [detachedKeyBuf.buffer] });
  assert.equal(detachedKeyBuf.buffer.byteLength, 0);
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(run, envelope, {
        ...options,
        resolveKey: () => detachedKeyBuf,
      }),
    /signature verification failed/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityV5Async(run, envelope, {
        ...options,
        resolveKey: () => detachedKeyBuf,
      }),
    /signature verification failed/i
  );

  // Adversarial getter TOCTOU on `run.runId`: must only be read once during verification.
  let runIdReads = 0;
  const evilRun = {
    ...run,
    get runId() {
      runIdReads += 1;
      return runIdReads === 1 ? run.runId : `sha256-${'f'.repeat(64)}`;
    },
  };
  const syncRunGetterRes = verifyKnowledgeRunAuthorityV5(
    evilRun,
    envelope,
    options
  );
  assert.equal(syncRunGetterRes.runId, run.runId);
  assert.equal(runIdReads, 1);

  runIdReads = 0;
  const asyncRunGetterRes = await verifyKnowledgeRunAuthorityV5Async(
    evilRun,
    envelope,
    options
  );
  assert.equal(asyncRunGetterRes.runId, run.runId);
  assert.equal(runIdReads, 1);

  // Cyclic run object must fail cleanly.
  const cyclicRun = { ...run };
  cyclicRun.events = [cyclicRun];
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(cyclicRun, envelope, options),
    /Malformed V5 durable run/
  );
  await assert.rejects(
    () => verifyKnowledgeRunAuthorityV5Async(cyclicRun, envelope, options),
    /Malformed V5 durable run/
  );

  // Single-read getters on options.now and envelope.signature in runAuthorityRootV1.
  let nowReads = 0;
  const singleReadOptions = {
    expectedKeyringRoot: options.expectedKeyringRoot,
    get now() {
      nowReads += 1;
      return nowReads === 1 ? 20 : 999999;
    },
    resolveKey: options.resolveKey,
    verifySignature: options.verifySignature,
  };
  assert.equal(
    verifyKnowledgeRunAuthorityV5(run, envelope, singleReadOptions).valid,
    true
  );
  assert.equal(nowReads, 1);

  let sigReads = 0;
  const singleReadEnvelope = {
    ...envelope,
    get signature() {
      sigReads += 1;
      return sigReads === 1
        ? Uint8Array.from([1, 2, 3, 4])
        : Uint8Array.from([0, 0, 0, 0]);
    },
  };
  assert.equal(runAuthorityRootV1(singleReadEnvelope), expectedRoot);
  assert.equal(sigReads, 1);
});

test('verifyKnowledgeRunAuthorityV5(Async) rejects prototype-stripped and Symbol.toStringTag-spoofed Error brands before copying fields', async () => {
  const { run, envelope, options } = makeFixture();

  const makeStrippedErrorRun = (proto, spoofTag) => {
    let nestedReads = 0;
    const err = new Error('forged');
    Object.assign(err, run);
    Object.defineProperty(err, 'events', {
      enumerable: true,
      get() {
        nestedReads += 1;
        return run.events;
      },
    });
    if (spoofTag) {
      Object.defineProperty(err, Symbol.toStringTag, {
        value: 'Object',
        configurable: true,
      });
    }
    Object.setPrototypeOf(err, proto);
    return { err, getNestedReads: () => nestedReads };
  };

  for (const [proto, spoofTag] of [
    [null, false],
    [Object.prototype, false],
    [null, true],
    [Object.prototype, true],
  ]) {
    const { err, getNestedReads } = makeStrippedErrorRun(proto, spoofTag);
    assert.throws(
      () => verifyKnowledgeRunAuthorityV5(err, envelope, options),
      /Malformed V5 durable run/
    );
    await assert.rejects(
      () => verifyKnowledgeRunAuthorityV5Async(err, envelope, options),
      /Malformed V5 durable run/
    );
    assert.equal(getNestedReads(), 0);
  }

  // Nested prototype-stripped Error inside run must also fail closed before copying nested fields.
  let nestedFieldReads = 0;
  const nestedErr = new Error('nested');
  Object.defineProperty(nestedErr, 'leak', {
    enumerable: true,
    get() {
      nestedFieldReads += 1;
      return 'should-not-read';
    },
  });
  Object.setPrototypeOf(nestedErr, null);
  const runWithNestedError = {
    ...run,
    events: [nestedErr],
  };
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(runWithNestedError, envelope, options),
    /Malformed V5 durable run/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityV5Async(runWithNestedError, envelope, options),
    /Malformed V5 durable run/
  );
  assert.equal(nestedFieldReads, 0);

  // Null-prototype plain record remains accepted when valid.
  const nullProtoRun = Object.assign(Object.create(null), run);
  assert.equal(
    verifyKnowledgeRunAuthorityV5(nullProtoRun, envelope, options).valid,
    true
  );
  assert.equal(
    (await verifyKnowledgeRunAuthorityV5Async(nullProtoRun, envelope, options))
      .valid,
    true
  );
});

test('verifyKnowledgeRunAuthorityV5(Async) fails closed on revoked Proxy inputs without leaking raw TypeError', async () => {
  const { run, envelope, options } = makeFixture();
  const makeRevoked = () => {
    const rev = Proxy.revocable({}, {});
    rev.revoke();
    return rev.proxy;
  };

  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(makeRevoked(), envelope, options),
    /Malformed V5 durable run/
  );
  await assert.rejects(
    () => verifyKnowledgeRunAuthorityV5Async(makeRevoked(), envelope, options),
    /Malformed V5 durable run/
  );

  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(
        { ...run, events: [makeRevoked()] },
        envelope,
        options
      ),
    /Malformed V5 durable run/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityV5Async(
        { ...run, events: [makeRevoked()] },
        envelope,
        options
      ),
    /Malformed V5 durable run/
  );

  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, makeRevoked(), options),
    /Malformed or expired V5 run authority envelope/
  );
  await assert.rejects(
    () => verifyKnowledgeRunAuthorityV5Async(run, makeRevoked(), options),
    /Malformed or expired V5 run authority envelope/
  );

  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, envelope, makeRevoked()),
    /Malformed V5 run authority verification options/
  );
  await assert.rejects(
    () => verifyKnowledgeRunAuthorityV5Async(run, envelope, makeRevoked()),
    /Malformed V5 run authority verification options/
  );
});
