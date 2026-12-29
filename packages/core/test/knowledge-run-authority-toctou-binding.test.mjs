import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  verifyKnowledgeRunAuthorityV5,
  verifyKnowledgeRunAuthorityV5Async,
} from '../dist/index.js';

const KEY = new Uint8Array(32).fill(7);
const SIG = new Uint8Array(64).fill(9);

function makeRuns() {
  const imageA = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('img-a'), meta: {} },
    ],
  });
  const imageB = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('img-b'), meta: {} },
    ],
  });
  const runA = createKnowledgeRunV1({
    agentId: 'agent-a',
    imageStateRoot: imageA.stateRoot,
    input: { task: 'a' },
    createdAt: 100,
  });
  const runB = createKnowledgeRunV1({
    agentId: 'agent-b',
    imageStateRoot: imageB.stateRoot,
    input: { task: 'b' },
    createdAt: 200,
  });
  return { runA, runB };
}

function envelopeFor(run) {
  return {
    version: 1,
    issuer: 'root',
    subject: run.agentId,
    runId: run.runId,
    runRoot: run.runRoot,
    imageStateRoot: run.imageStateRoot,
    issuedAt: 100,
    expiresAt: 1000,
    algorithm: 'Ed25519',
    keyId: 'root-k1',
    signature: SIG,
  };
}

test('TOCTOU getter on run.runId/runRoot/imageStateRoot cannot forge run authority binding', async () => {
  const { runA, runB } = makeRuns();
  const envB = envelopeFor(runB);

  // Legitimate binding succeeds.
  const ok = verifyKnowledgeRunAuthorityV5(runB, envB, {
    now: 250,
    resolveKey: () => KEY,
    verifySignature: () => true,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.runId, runB.runId);

  // Hostile run presents runA's roots during verifyKnowledgeRunV1 and flips to
  // runB's roots on a subsequent read (which used to bypass assertBinding).
  const makeHostileRun = () => {
    let runIdReads = 0;
    let runRootReads = 0;
    let imageRootReads = 0;
    const hostile = { ...runA };
    Object.defineProperty(hostile, 'runId', {
      enumerable: true,
      get() {
        runIdReads += 1;
        return runIdReads <= 4 ? runA.runId : runB.runId;
      },
    });
    Object.defineProperty(hostile, 'runRoot', {
      enumerable: true,
      get() {
        runRootReads += 1;
        return runRootReads <= 3 ? runA.runRoot : runB.runRoot;
      },
    });
    Object.defineProperty(hostile, 'imageStateRoot', {
      enumerable: true,
      get() {
        imageRootReads += 1;
        return imageRootReads <= 4 ? runA.imageStateRoot : runB.imageStateRoot;
      },
    });
    return hostile;
  };

  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(makeHostileRun(), envB, {
        now: 250,
        resolveKey: () => KEY,
        verifySignature: () => true,
      }),
    /binding mismatch|Malformed|mismatch/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityV5Async(makeHostileRun(), envB, {
        now: 250,
        resolveKey: () => KEY,
        verifySignature: async () => true,
      }),
    /binding mismatch|Malformed|mismatch/i
  );
});

test('throwing getters and revoked proxies on options or envelope fail closed', async () => {
  const { runB } = makeRuns();
  const envB = envelopeFor(runB);

  const { proxy: revokedOpts, revoke: revokeOpts } = Proxy.revocable(
    { now: 250, resolveKey: () => KEY, verifySignature: () => true },
    {}
  );
  revokeOpts();
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(runB, envB, revokedOpts),
    /Malformed V5 run authority verification options/i
  );

  const throwingOpts = {
    now: 250,
    resolveKey: () => KEY,
    get verifySignature() {
      throw new RangeError('boom options');
    },
  };
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(runB, envB, throwingOpts),
    /Malformed V5 run authority verification options/i
  );

  const throwingEnv = {
    ...envB,
    get issuer() {
      throw new RangeError('boom envelope');
    },
  };
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(runB, throwingEnv, {
        now: 250,
        resolveKey: () => KEY,
        verifySignature: () => true,
      }),
    /Malformed or expired V5 run authority envelope/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityV5Async(runB, throwingEnv, {
        now: 250,
        resolveKey: () => KEY,
        verifySignature: async () => true,
      }),
    /Malformed or expired V5 run authority envelope/i
  );

  // Revoked Proxy on signature and resolved key fail closed.
  const { proxy: revokedSig, revoke: revokeSig } = Proxy.revocable(SIG, {});
  revokeSig();
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(
        runB,
        { ...envB, signature: revokedSig },
        { now: 250, resolveKey: () => KEY, verifySignature: () => true }
      ),
    /Malformed or expired V5 run authority envelope/i
  );

  const { proxy: revokedKey, revoke: revokeKey } = Proxy.revocable(KEY, {});
  revokeKey();
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(runB, envB, {
        now: 250,
        resolveKey: () => revokedKey,
        verifySignature: () => true,
      }),
    /signature verification failed/i
  );
});
