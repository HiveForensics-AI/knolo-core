import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  signKnowledgeSyncRequestWithEd25519,
  signKnowledgeSyncResponseWithEd25519,
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncRequestV5Async,
  verifyKnowledgeSyncResponseV5,
  verifyKnowledgeSyncResponseV5Async,
} from '../dist/index.js';

async function makeFixture() {
  const localPair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const peerPair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const localPublicKey = new Uint8Array(await webcrypto.subtle.exportKey('raw', localPair.publicKey));
  const peerPublicKey = new Uint8Array(await webcrypto.subtle.exportKey('raw', peerPair.publicKey));
  const image = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('sync'), meta: {} }],
  });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const summary = createKnowledgeSyncSummaryV1(image, keyringRoot);
  const request = await signKnowledgeSyncRequestWithEd25519(
    createKnowledgeSyncRequestV1({
      version: 1,
      kind: 'sync-request',
      sender: 'local',
      summary,
      wantObjectIds: [],
      wantEventIds: [],
      algorithm: 'Ed25519',
      keyId: 'local-1',
      keyringRoot,
      nonce: Uint8Array.from([1, 2, 3, 4]),
      issuedAt: 0,
      expiresAt: 300,
    }),
    localPair.privateKey,
    webcrypto
  );
  const response = await signKnowledgeSyncResponseWithEd25519(
    createKnowledgeSyncResponseV1({
      request,
      version: 1,
      kind: 'sync-response',
      responder: 'peer',
      summary,
      relation: 'equal',
      objectIds: [],
      eventIds: [],
      algorithm: 'Ed25519',
      keyId: 'peer-1',
      keyringRoot,
      issuedAt: 0,
      expiresAt: 300,
    }),
    peerPair.privateKey,
    webcrypto
  );
  return { localPublicKey, peerPublicKey, summary, keyringRoot, request, response };
}

test('V5 sync protocol rejects empty keys, inherited fields, arrays, and negative/-0 timestamps while accepting valid messages', async () => {
  const { localPublicKey, peerPublicKey, summary, keyringRoot, request, response } = await makeFixture();
  const reqOpts = {
    now: 0,
    expectedKeyringRoot: keyringRoot,
    resolveKey: () => localPublicKey,
    verifySignature: () => true,
  };
  const resOpts = {
    now: 0,
    expectedKeyringRoot: keyringRoot,
    resolveKey: () => peerPublicKey,
    verifySignature: () => true,
  };

  // Valid timestamp 0 and async verifiers returning strict true succeed.
  verifyKnowledgeSyncRequestV5(request, reqOpts);
  verifyKnowledgeSyncResponseV5(request, response, resOpts);
  await verifyKnowledgeSyncRequestV5Async(request, { ...reqOpts, verifySignature: async () => true });
  await verifyKnowledgeSyncResponseV5Async(request, response, { ...resOpts, verifySignature: async () => true });

  // Empty resolved key must fail closed before calling verifySignature.
  let called = 0;
  const emptyKeyReqOpts = {
    ...reqOpts,
    resolveKey: () => new Uint8Array(),
    verifySignature: () => {
      called += 1;
      return true;
    },
  };
  assert.throws(() => verifyKnowledgeSyncRequestV5(request, emptyKeyReqOpts), /signature verification failed/i);
  await assert.rejects(() => verifyKnowledgeSyncRequestV5Async(request, emptyKeyReqOpts), /signature verification failed/i);
  assert.throws(() => verifyKnowledgeSyncResponseV5(request, response, emptyKeyReqOpts), /signature verification failed/i);
  await assert.rejects(() => verifyKnowledgeSyncResponseV5Async(request, response, emptyKeyReqOpts), /signature verification failed/i);
  assert.equal(called, 0);

  // Prototype-inherited request, response, summary, and options fields must fail closed.
  assert.throws(() => verifyKnowledgeSyncRequestV5(Object.create(request), reqOpts), /Malformed V5 sync request/i);
  assert.throws(() => verifyKnowledgeSyncResponseV5(request, Object.create(response), resOpts), /Malformed V5 sync response/i);
  assert.throws(() => verifyKnowledgeSyncRequestV5({ ...request, summary: Object.create(summary) }, reqOpts), /Malformed V5 sync summary/i);
  assert.throws(() => verifyKnowledgeSyncRequestV5(request, Object.create(reqOpts)), /validity window/i);
  assert.throws(() => verifyKnowledgeSyncRequestV5(request, null), /options must be an object/i);
  await assert.rejects(() => verifyKnowledgeSyncResponseV5Async(request, response, null), /options must be an object/i);

  // Array-backed request, response, or summary must fail closed.
  assert.throws(() => verifyKnowledgeSyncRequestV5(Object.assign([], request), reqOpts), /Malformed V5 sync request/i);
  assert.throws(() => verifyKnowledgeSyncResponseV5(request, Object.assign([], response), resOpts), /Malformed V5 sync response/i);
  assert.throws(() => verifyKnowledgeSyncRequestV5({ ...request, summary: Object.assign([], summary) }, reqOpts), /Malformed V5 sync summary/i);

  // Negative and -0 timestamps must fail closed on creation and verification.
  assert.throws(
    () =>
      createKnowledgeSyncRequestV1({
        version: 1,
        kind: 'sync-request',
        sender: 'local',
        summary,
        wantObjectIds: [],
        wantEventIds: [],
        algorithm: 'Ed25519',
        nonce: Uint8Array.from([1]),
        issuedAt: -1,
        expiresAt: 10,
      }),
    /window/i
  );
  assert.throws(
    () =>
      createKnowledgeSyncRequestV1({
        version: 1,
        kind: 'sync-request',
        sender: 'local',
        summary,
        wantObjectIds: [],
        wantEventIds: [],
        algorithm: 'Ed25519',
        nonce: Uint8Array.from([1]),
        issuedAt: -0,
        expiresAt: 10,
      }),
    /window/i
  );
  assert.throws(() => verifyKnowledgeSyncRequestV5(request, { ...reqOpts, now: -0 }), /validity window/i);
  assert.throws(() => verifyKnowledgeSyncResponseV5(request, response, { ...resOpts, now: -0 }), /validity window/i);
  await assert.rejects(() => verifyKnowledgeSyncRequestV5Async(request, { ...reqOpts, now: -1 }), /validity window/i);
});
