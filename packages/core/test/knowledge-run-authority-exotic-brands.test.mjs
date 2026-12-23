import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  verifyKnowledgeRunAuthorityV5,
  verifyKnowledgeRunAuthorityV5Async,
} from '../dist/index.js';

function reparent(value, proto, props) {
  Object.setPrototypeOf(value, proto);
  return Object.assign(value, props);
}

test('verifyKnowledgeRunAuthorityV5(Async) rejects prototype-stripped exotic built-ins in options and envelope', async () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('run-auth'),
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

  const exotics = [
    reparent(new WeakRef({}), Object.prototype, options),
    reparent(new FinalizationRegistry(() => {}), null, options),
    reparent(new Map(), Object.prototype, options),
    reparent(Promise.resolve(), null, options),
    reparent(Object(Symbol('s')), null, options),
    Object.assign(
      vm.runInNewContext('Object.setPrototypeOf(new WeakRef({}), null)'),
      options
    ),
  ];
  for (const badOpts of exotics) {
    assert.throws(
      () => verifyKnowledgeRunAuthorityV5(run, envelope, badOpts),
      /options/i
    );
    await assert.rejects(
      () => verifyKnowledgeRunAuthorityV5Async(run, envelope, badOpts),
      /options/i
    );
  }
  const exoticEnvelope = reparent(new WeakRef({}), null, envelope);
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(run, exoticEnvelope, options),
    /envelope/i
  );
  await assert.rejects(
    () => verifyKnowledgeRunAuthorityV5Async(run, exoticEnvelope, options),
    /envelope/i
  );
});
