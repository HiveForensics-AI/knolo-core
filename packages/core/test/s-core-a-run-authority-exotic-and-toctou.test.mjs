import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  runAuthorityPayloadV1,
  runAuthorityRootV1,
  verifyKnowledgeRunAuthorityV5,
  verifyKnowledgeRunAuthorityV5Async,
} from '../dist/index.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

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

function makeStrippedExotics(fields) {
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), fields);
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), fields),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const customProto = Object.create(null, {
    [Symbol.toStringTag]: { value: 'Object', configurable: true },
  });
  const protoTagSpoofedError = Object.assign(
    Object.setPrototypeOf(new Error('x'), customProto),
    fields
  );
  const argsObj = (function () {
    return Object.assign(arguments, fields);
  })();
  const strippedDate = Object.assign(Object.setPrototypeOf(new Date(), null), fields);
  const strippedMap = Object.assign(Object.setPrototypeOf(new Map(), null), fields);
  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    fields
  );
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  return [
    strippedError,
    tagSpoofedError,
    protoTagSpoofedError,
    argsObj,
    strippedDate,
    strippedMap,
    strippedWeakRef,
    revoked.proxy,
  ];
}

test('verifyKnowledgeRunAuthorityV5(Async) rejects prototype-stripped Errors, tag-spoofed Errors, arguments, exotic built-ins, and revoked proxies', async () => {
  const { run, envelope, options } = makeFixture();

  for (const badOpts of makeStrippedExotics(options)) {
    assert.throws(() => verifyKnowledgeRunAuthorityV5(run, envelope, badOpts), /options/i);
    await assert.rejects(() => verifyKnowledgeRunAuthorityV5Async(run, envelope, badOpts), /options/i);
  }
  for (const badEnv of makeStrippedExotics(envelope)) {
    assert.throws(() => verifyKnowledgeRunAuthorityV5(run, badEnv, options), /malformed|expired/i);
    await assert.rejects(() => verifyKnowledgeRunAuthorityV5Async(run, badEnv, options), /malformed|expired/i);
    assert.throws(() => runAuthorityPayloadV1(badEnv), /malformed|expired/i);
    assert.throws(() => runAuthorityRootV1(badEnv), /malformed|expired/i);
  }
  for (const badRun of makeStrippedExotics(run)) {
    assert.throws(() => verifyKnowledgeRunAuthorityV5(badRun, envelope, options), /malformed/i);
    await assert.rejects(() => verifyKnowledgeRunAuthorityV5Async(badRun, envelope, options), /malformed/i);
  }
});

test('verifyKnowledgeRunAuthorityV5(Async) reads options and run fields once and blocks getter TOCTOU', async () => {
  const { run, envelope, options } = makeFixture();
  let resolveKeyReads = 0;
  let verifySigReads = 0;
  let nowReads = 0;
  const singleReadOpts = {};
  Object.defineProperties(singleReadOpts, {
    now: {
      enumerable: true,
      get() {
        nowReads += 1;
        return 20;
      },
    },
    expectedKeyringRoot: {
      enumerable: true,
      value: options.expectedKeyringRoot,
    },
    resolveKey: {
      enumerable: true,
      get() {
        resolveKeyReads += 1;
        return () => Uint8Array.from([9, 8, 7, 6]);
      },
    },
    verifySignature: {
      enumerable: true,
      get() {
        verifySigReads += 1;
        return () => true;
      },
    },
  });
  const res = verifyKnowledgeRunAuthorityV5(run, envelope, singleReadOpts);
  assert.equal(res.valid, true);
  assert.equal(nowReads, 1);
  assert.equal(resolveKeyReads, 1);
  assert.equal(verifySigReads, 1);

  // TOCTOU getter on run.runId flipping between verifyKnowledgeRunV1 and assertBinding must see one consistent snapshot.
  let runIdReads = 0;
  const toctouRun = { ...run };
  Object.defineProperty(toctouRun, 'runId', {
    enumerable: true,
    get() {
      runIdReads += 1;
      return runIdReads === 1 ? run.runId : `sha256-${'f'.repeat(64)}`;
    },
  });
  const verified = verifyKnowledgeRunAuthorityV5(toctouRun, envelope, options);
  assert.equal(verified.runId, run.runId);
  assert.equal(runIdReads, 1);
});

test('verifyKnowledgeRunAuthorityV5(Async) and runAuthorityRootV1 copy intrinsic Uint8Array slots and reject detached buffers', async () => {
  const { run, envelope, options } = makeFixture();
  const crossRealmSig = vm.runInNewContext('new Uint8Array([1, 2, 3, 4])');
  const crossRealmKey = vm.runInNewContext('new Uint8Array([9, 8, 7, 6])');
  const verified = verifyKnowledgeRunAuthorityV5(
    run,
    { ...envelope, signature: crossRealmSig },
    { ...options, resolveKey: () => crossRealmKey }
  );
  assert.equal(verified.valid, true);
  assert.equal(verified.envelopeRoot, runAuthorityRootV1({ ...envelope, signature: crossRealmSig }));

  // Detached signature and detached resolved key must be rejected cleanly on Node 20 and Node 22.
  const sigAb = new ArrayBuffer(4);
  const detachedSig = new Uint8Array(sigAb);
  detachArrayBuffer(sigAb);
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, { ...envelope, signature: detachedSig }, options),
    /malformed|expired/i
  );
  assert.throws(() => runAuthorityRootV1({ ...envelope, signature: detachedSig }), /malformed|expired/i);

  const keyAb = new ArrayBuffer(4);
  const detachedKey = new Uint8Array(keyAb);
  detachArrayBuffer(keyAb);
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, envelope, { ...options, resolveKey: () => detachedKey }),
    /signature verification failed/i
  );
  await assert.rejects(
    () => verifyKnowledgeRunAuthorityV5Async(run, envelope, { ...options, resolveKey: () => detachedKey }),
    /signature verification failed/i
  );

  // Shadowed Symbol.iterator on Uint8Array subclass cannot alter signature bytes.
  const shadowedSig = Uint8Array.from([1, 2, 3, 4]);
  Object.defineProperty(shadowedSig, Symbol.iterator, {
    value: function* () {
      yield 99;
      yield 99;
      yield 99;
      yield 99;
    },
  });
  let observedSig;
  verifyKnowledgeRunAuthorityV5(
    run,
    { ...envelope, signature: shadowedSig },
    {
      ...options,
      verifySignature: (_alg, _key, _payload, sig) => {
        observedSig = sig;
        return true;
      },
    }
  );
  assert.deepEqual(observedSig, Uint8Array.from([1, 2, 3, 4]));
});
