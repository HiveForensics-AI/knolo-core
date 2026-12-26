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
        bytes: new TextEncoder().encode('run-authority-snapshot'),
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

test('verifyKnowledgeRunAuthorityV5(Async) reads options callbacks once (TOCTOU getter defense)', async () => {
  const { run, envelope, keyringRoot } = makeFixture();

  let syncResolveReads = 0;
  let syncVerifyReads = 0;
  let syncNowReads = 0;
  const syncOptions = {};
  Object.defineProperty(syncOptions, 'now', {
    enumerable: true,
    get() {
      syncNowReads += 1;
      return 20;
    },
  });
  Object.defineProperty(syncOptions, 'expectedKeyringRoot', {
    enumerable: true,
    value: keyringRoot,
  });
  Object.defineProperty(syncOptions, 'resolveKey', {
    enumerable: true,
    get() {
      syncResolveReads += 1;
      return syncResolveReads === 1
        ? () => Uint8Array.from([9, 8, 7, 6])
        : () => Uint8Array.from([0, 0, 0, 0]);
    },
  });
  Object.defineProperty(syncOptions, 'verifySignature', {
    enumerable: true,
    get() {
      syncVerifyReads += 1;
      return syncVerifyReads === 1 ? () => false : () => true;
    },
  });

  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, envelope, syncOptions),
    /signature verification failed/i
  );
  assert.equal(syncNowReads, 1);
  assert.equal(syncResolveReads, 1);
  assert.equal(syncVerifyReads, 1);

  let asyncResolveReads = 0;
  let asyncVerifyReads = 0;
  const asyncOptions = { now: 20, expectedKeyringRoot: keyringRoot };
  Object.defineProperty(asyncOptions, 'resolveKey', {
    enumerable: true,
    get() {
      asyncResolveReads += 1;
      return asyncResolveReads === 1
        ? () => Uint8Array.from([9, 8, 7, 6])
        : () => Uint8Array.from([0, 0, 0, 0]);
    },
  });
  Object.defineProperty(asyncOptions, 'verifySignature', {
    enumerable: true,
    get() {
      asyncVerifyReads += 1;
      return asyncVerifyReads === 1 ? async () => false : async () => true;
    },
  });

  await assert.rejects(
    () => verifyKnowledgeRunAuthorityV5Async(run, envelope, asyncOptions),
    /signature verification failed/i
  );
  assert.equal(asyncResolveReads, 1);
  assert.equal(asyncVerifyReads, 1);
});

test('verifyKnowledgeRunAuthorityV5(Async) snapshots run once before verification and binding', async () => {
  const { run, envelope, options } = makeFixture();
  const forgedRunRoot = `sha256-${'f'.repeat(64)}`;
  const forgedEnvelope = { ...envelope, runRoot: forgedRunRoot };

  let runRootReads = 0;
  const toctouRun = { ...run };
  Object.defineProperty(toctouRun, 'runRoot', {
    enumerable: true,
    configurable: true,
    get() {
      runRootReads += 1;
      // Returns authentic runRoot on first read (verifyKnowledgeRunV1) and
      // forgedRunRoot on later reads (assertBinding) if not snapshotted once.
      return runRootReads <= 2 ? run.runRoot : forgedRunRoot;
    },
  });

  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(toctouRun, forgedEnvelope, options),
    /binding mismatch/i
  );
  assert.equal(runRootReads, 1);

  runRootReads = 0;
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityV5Async(toctouRun, forgedEnvelope, options),
    /binding mismatch/i
  );
  assert.equal(runRootReads, 1);
});

test('verifyKnowledgeRunAuthorityV5(Async) snapshots internal-slot bytes and rejects fake or detached Uint8Arrays', async () => {
  const { run, envelope, options } = makeFixture();

  // Fake Uint8Array via Object.create(Uint8Array.prototype) must be rejected.
  const fakeSig = Object.create(Uint8Array.prototype);
  Object.defineProperty(fakeSig, 'length', { value: 4 });
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(
        run,
        { ...envelope, signature: fakeSig },
        options
      ),
    /malformed|expired/i
  );
  assert.throws(
    () => runAuthorityRootV1({ ...envelope, signature: fakeSig }),
    /malformed|expired/i
  );
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(run, envelope, {
        ...options,
        resolveKey: () => fakeSig,
      }),
    /signature verification failed/i
  );

  // Detached ArrayBuffer backing signature or resolved key must be rejected.
  const sigBuf = new ArrayBuffer(4);
  const detachedSig = new Uint8Array(sigBuf);
  structuredClone(sigBuf, { transfer: [sigBuf] });
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(
        run,
        { ...envelope, signature: detachedSig },
        options
      ),
    /malformed|expired/i
  );
  const keyBuf = new ArrayBuffer(4);
  const detachedKey = new Uint8Array(keyBuf);
  structuredClone(keyBuf, { transfer: [keyBuf] });
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityV5Async(run, envelope, {
        ...options,
        resolveKey: () => detachedKey,
      }),
    /signature verification failed/i
  );

  // Overridden Symbol.iterator / buffer getters on Uint8Array must be ignored in favor of internal slots.
  const realSig = Uint8Array.from([1, 2, 3, 4]);
  Object.defineProperty(realSig, Symbol.iterator, {
    value() {
      return [9, 9, 9, 9].values();
    },
  });
  Object.defineProperty(realSig, 'buffer', {
    get() {
      throw new Error('custom buffer getter must not be invoked');
    },
  });

  const realKey = Uint8Array.from([5, 6, 7, 8]);
  Object.defineProperty(realKey, Symbol.iterator, {
    value() {
      return [0, 0, 0, 0].values();
    },
  });
  Object.defineProperty(realKey, 'byteOffset', {
    get() {
      throw new Error('custom byteOffset getter must not be invoked');
    },
  });

  const observed = [];
  const res = verifyKnowledgeRunAuthorityV5(
    run,
    { ...envelope, signature: realSig },
    {
      ...options,
      resolveKey: () => realKey,
      verifySignature: (_alg, key, _payload, sig) => {
        observed.push({ key: Array.from(key), sig: Array.from(sig) });
        return true;
      },
    }
  );
  assert.equal(res.valid, true);
  assert.deepEqual(observed, [{ key: [5, 6, 7, 8], sig: [1, 2, 3, 4] }]);
  assert.equal(res.envelopeRoot, runAuthorityRootV1(envelope));
});

test('snapshotUint8Array ignores ArrayBuffer constructor/Symbol.species getters, copies defensively, and rejects detached buffers', async () => {
  const { run, envelope, options } = makeFixture();
  const expectedRoot = runAuthorityRootV1(envelope);

  // 1a. Subarray backed by an ArrayBuffer with a throwing own `constructor` getter.
  const sigBacking = new ArrayBuffer(8);
  new Uint8Array(sigBacking).set([99, 99, 1, 2, 3, 4, 99, 99]);
  const sigWithThrowingCtor = new Uint8Array(sigBacking, 2, 4);
  let ctorGetterCalls = 0;
  Object.defineProperty(sigBacking, 'constructor', {
    configurable: true,
    get() {
      ctorGetterCalls += 1;
      throw new Error('buffer.constructor getter must not be invoked');
    },
  });

  // 1b. Resolved key backed by an ArrayBuffer with a mutating/throwing `constructor[Symbol.species]` getter.
  const keyBacking = new ArrayBuffer(6);
  new Uint8Array(keyBacking).set([88, 5, 6, 7, 8, 88]);
  const keyWithSpeciesTrap = new Uint8Array(keyBacking, 1, 4);
  let speciesGetterCalls = 0;
  const customCtor = {};
  Object.defineProperty(customCtor, Symbol.species, {
    configurable: true,
    get() {
      speciesGetterCalls += 1;
      keyWithSpeciesTrap.fill(0);
      throw new Error('Symbol.species getter must not be invoked');
    },
  });
  Object.defineProperty(keyBacking, 'constructor', {
    configurable: true,
    value: customCtor,
  });

  assert.equal(
    runAuthorityRootV1({ ...envelope, signature: sigWithThrowingCtor }),
    expectedRoot
  );
  assert.equal(ctorGetterCalls, 0);

  const observedSync = [];
  const syncRes = verifyKnowledgeRunAuthorityV5(
    run,
    { ...envelope, signature: sigWithThrowingCtor },
    {
      ...options,
      resolveKey: () => {
        // Mutating the source signature buffer after envelope snapshot must not affect snapshot bytes.
        sigWithThrowingCtor.set([9, 9, 9, 9]);
        return keyWithSpeciesTrap;
      },
      verifySignature: (_alg, key, _payload, sig) => {
        // Mutating the source key buffer after key snapshot must not affect the copied key.
        keyWithSpeciesTrap.set([0, 0, 0, 0]);
        observedSync.push({ key: Array.from(key), sig: Array.from(sig) });
        return true;
      },
    }
  );
  assert.equal(syncRes.valid, true);
  assert.equal(syncRes.envelopeRoot, expectedRoot);
  assert.deepEqual(observedSync, [{ key: [5, 6, 7, 8], sig: [1, 2, 3, 4] }]);
  assert.equal(ctorGetterCalls, 0);
  assert.equal(speciesGetterCalls, 0);

  // 1c. Mutating own `constructor` getter (non-throwing) must also never be invoked on async path.
  const asyncSigBacking = new ArrayBuffer(4);
  const asyncSig = new Uint8Array(asyncSigBacking);
  asyncSig.set([1, 2, 3, 4]);
  let mutatingCtorCalls = 0;
  Object.defineProperty(asyncSigBacking, 'constructor', {
    configurable: true,
    get() {
      mutatingCtorCalls += 1;
      asyncSig.set([9, 9, 9, 9]);
      return ArrayBuffer;
    },
  });

  const asyncKeyBacking = new ArrayBuffer(4);
  const asyncKey = new Uint8Array(asyncKeyBacking);
  asyncKey.set([5, 6, 7, 8]);
  Object.defineProperty(asyncKeyBacking, 'constructor', {
    configurable: true,
    get() {
      mutatingCtorCalls += 1;
      asyncKey.set([0, 0, 0, 0]);
      return ArrayBuffer;
    },
  });

  const observedAsync = [];
  const asyncRes = await verifyKnowledgeRunAuthorityV5Async(
    run,
    { ...envelope, signature: asyncSig },
    {
      ...options,
      resolveKey: () => asyncKey,
      verifySignature: async (_alg, key, _payload, sig) => {
        observedAsync.push({ key: Array.from(key), sig: Array.from(sig) });
        return true;
      },
    }
  );
  assert.equal(asyncRes.valid, true);
  assert.equal(asyncRes.envelopeRoot, expectedRoot);
  assert.deepEqual(observedAsync, [{ key: [5, 6, 7, 8], sig: [1, 2, 3, 4] }]);
  assert.equal(mutatingCtorCalls, 0);

  // 2. Detached buffers (both non-empty and 0-byte) remain cleanly rejected.
  const detachedSigBuf = new ArrayBuffer(4);
  const detachedSig = new Uint8Array(detachedSigBuf);
  detachedSig.set([1, 2, 3, 4]);
  structuredClone(detachedSigBuf, { transfer: [detachedSigBuf] });

  assert.throws(
    () => runAuthorityRootV1({ ...envelope, signature: detachedSig }),
    /malformed|expired/i
  );
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(
        run,
        { ...envelope, signature: detachedSig },
        options
      ),
    /malformed|expired/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityV5Async(
        run,
        { ...envelope, signature: detachedSig },
        options
      ),
    /malformed|expired/i
  );

  const detachedZeroBuf = new ArrayBuffer(0);
  const detachedZeroSig = new Uint8Array(detachedZeroBuf);
  structuredClone(detachedZeroBuf, { transfer: [detachedZeroBuf] });
  assert.throws(
    () => runAuthorityRootV1({ ...envelope, signature: detachedZeroSig }),
    /malformed|expired/i
  );

  const detachedKeyBuf = new ArrayBuffer(4);
  const detachedKey = new Uint8Array(detachedKeyBuf);
  detachedKey.set([5, 6, 7, 8]);
  structuredClone(detachedKeyBuf, { transfer: [detachedKeyBuf] });
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(run, envelope, {
        ...options,
        resolveKey: () => detachedKey,
      }),
    /signature verification failed/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityV5Async(run, envelope, {
        ...options,
        resolveKey: () => detachedKey,
      }),
    /signature verification failed/i
  );
});
