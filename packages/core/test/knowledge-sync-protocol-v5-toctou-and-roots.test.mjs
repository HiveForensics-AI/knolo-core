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
  syncRequestRootV1,
  syncResponseRootV1,
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncRequestV5Async,
  verifyKnowledgeSyncResponseV5,
  verifyKnowledgeSyncResponseV5Async,
} from '../dist/index.js';

async function makeSignedFixture() {
  const localPair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const peerPair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const localPublicKey = new Uint8Array(await webcrypto.subtle.exportKey('raw', localPair.publicKey));
  const peerPublicKey = new Uint8Array(await webcrypto.subtle.exportKey('raw', peerPair.publicKey));
  const image = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('sync-toctou'), meta: {} }],
  });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const summary = createKnowledgeSyncSummaryV1(image, keyringRoot);
  const unsignedRequest = createKnowledgeSyncRequestV1({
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
    issuedAt: 100,
    expiresAt: 300,
  });
  const request = await signKnowledgeSyncRequestWithEd25519(unsignedRequest, localPair.privateKey, webcrypto);
  const unsignedResponse = createKnowledgeSyncResponseV1({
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
    issuedAt: 100,
    expiresAt: 300,
  });
  const response = await signKnowledgeSyncResponseWithEd25519(unsignedResponse, peerPair.privateKey, webcrypto);
  const verifyEd25519 = async (_algorithm, key, message, signature) => {
    const imported = await webcrypto.subtle.importKey('raw', key, { name: 'Ed25519' }, false, ['verify']);
    return webcrypto.subtle.verify('Ed25519', imported, signature, message);
  };
  return {
    localPair,
    peerPair,
    localPublicKey,
    peerPublicKey,
    image,
    keyringRoot,
    summary,
    unsignedRequest,
    request,
    unsignedResponse,
    response,
    verifyEd25519,
  };
}

function makeDetachedUint8Array() {
  const buf = new ArrayBuffer(8);
  const view = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  return view;
}

test('V5 sync protocol snapshots request and response once to block getter TOCTOU expiry and keyringRoot bypasses', async () => {
  const { localPublicKey, peerPublicKey, keyringRoot, request, response, verifyEd25519 } = await makeSignedFixture();

  // Expired signed request tries to return expiresAt=1000 during window check and 300 during payload hashing.
  let reqExpiresReads = 0;
  const toctouRequest = { ...request };
  Object.defineProperty(toctouRequest, 'expiresAt', {
    enumerable: true,
    get() {
      reqExpiresReads += 1;
      return reqExpiresReads === 1 ? 1000 : 300;
    },
  });
  await assert.rejects(
    () =>
      verifyKnowledgeSyncRequestV5Async(toctouRequest, {
        now: 500,
        expectedKeyringRoot: keyringRoot,
        resolveKey: () => localPublicKey,
        verifySignature: verifyEd25519,
      }),
    /request ID mismatch|validity window|signature verification failed/i
  );
  assert.equal(reqExpiresReads, 1);

  let reqExpiresSyncReads = 0;
  const toctouRequestSync = { ...request };
  Object.defineProperty(toctouRequestSync, 'expiresAt', {
    enumerable: true,
    get() {
      reqExpiresSyncReads += 1;
      return reqExpiresSyncReads === 1 ? 300 : 1000;
    },
  });
  assert.throws(
    () =>
      verifyKnowledgeSyncRequestV5(toctouRequestSync, {
        now: 500,
        expectedKeyringRoot: keyringRoot,
        resolveKey: () => localPublicKey,
        verifySignature: () => true,
      }),
    /validity window/i
  );
  assert.equal(reqExpiresSyncReads, 1);

  // Expired signed response tries to return expiresAt=1000 on first read and 300 on payload signing read.
  let resExpiresReads = 0;
  const toctouResponse = { ...response };
  Object.defineProperty(toctouResponse, 'expiresAt', {
    enumerable: true,
    get() {
      resExpiresReads += 1;
      return resExpiresReads === 1 ? 1000 : 300;
    },
  });
  await assert.rejects(
    () =>
      verifyKnowledgeSyncResponseV5Async(request, toctouResponse, {
        now: 500,
        expectedKeyringRoot: keyringRoot,
        resolveKey: () => peerPublicKey,
        verifySignature: verifyEd25519,
      }),
    /signature verification failed|validity window/i
  );
  assert.equal(resExpiresReads, 1);

  // KeyringRoot getter TOCTOU on request must only be read once.
  let reqKeyringReads = 0;
  const wrongKeyringRoot = 'sha256-' + 'b'.repeat(64);
  const toctouKeyringReq = { ...request };
  Object.defineProperty(toctouKeyringReq, 'keyringRoot', {
    enumerable: true,
    get() {
      reqKeyringReads += 1;
      return reqKeyringReads === 1 ? wrongKeyringRoot : keyringRoot;
    },
  });
  await assert.rejects(
    () =>
      verifyKnowledgeSyncRequestV5Async(toctouKeyringReq, {
        now: 150,
        expectedKeyringRoot: wrongKeyringRoot,
        resolveKey: () => localPublicKey,
        verifySignature: verifyEd25519,
      }),
    /signature verification failed/i
  );
  assert.equal(reqKeyringReads, 1);
});

test('V5 sync protocol validates signatures in roots, rejects unsigned request bindings, inherited summary keyringRoot, null builders, and detached buffers', async () => {
  const { peerPair, peerPublicKey, image, keyringRoot, unsignedRequest, request, response, verifyEd25519 } = await makeSignedFixture();

  // syncRequestRootV1 and syncResponseRootV1 must reject non-Uint8Array, inherited, or detached signatures.
  assert.throws(() => syncRequestRootV1({ ...request, signature: 'not-bytes' }), /Malformed V5 sync request/i);
  assert.throws(() => syncResponseRootV1({ ...response, signature: 'not-bytes' }), /Malformed V5 sync response/i);
  const inheritedReqSig = Object.assign(Object.create({ signature: request.signature }), request);
  delete inheritedReqSig.signature;
  assert.throws(() => syncRequestRootV1(inheritedReqSig), /Malformed V5 sync request/i);
  const inheritedResSig = Object.assign(Object.create({ signature: response.signature }), response);
  delete inheritedResSig.signature;
  assert.throws(() => syncResponseRootV1(inheritedResSig), /Malformed V5 sync response/i);
  assert.throws(() => syncRequestRootV1({ ...request, signature: makeDetachedUint8Array() }), /Malformed V5 sync request/i);
  assert.throws(() => syncResponseRootV1({ ...response, signature: makeDetachedUint8Array() }), /Malformed V5 sync response/i);

  // verifyKnowledgeSyncResponseV5 / Async must reject responses bound to an unsigned request.
  const responseToUnsigned = await signKnowledgeSyncResponseWithEd25519(
    createKnowledgeSyncResponseV1({
      request: unsignedRequest,
      version: 1,
      kind: 'sync-response',
      responder: 'peer',
      summary: unsignedRequest.summary,
      relation: 'equal',
      objectIds: [],
      eventIds: [],
      algorithm: 'Ed25519',
      keyId: 'peer-1',
      keyringRoot,
      issuedAt: 100,
      expiresAt: 300,
    }),
    peerPair.privateKey,
    webcrypto
  );
  assert.throws(
    () =>
      verifyKnowledgeSyncResponseV5(unsignedRequest, responseToUnsigned, {
        now: 150,
        expectedKeyringRoot: keyringRoot,
        resolveKey: () => peerPublicKey,
        verifySignature: () => true,
      }),
    /Malformed V5 sync request/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeSyncResponseV5Async(unsignedRequest, responseToUnsigned, {
        now: 150,
        expectedKeyringRoot: keyringRoot,
        resolveKey: () => peerPublicKey,
        verifySignature: verifyEd25519,
      }),
    /Malformed V5 sync request/i
  );

  // Prototype-inherited keyringRoot on summary must not leak into syncSummaryRootV1.
  const unpinnedSummary = createKnowledgeSyncSummaryV1(image);
  const summaryWithInheritedKeyring = Object.assign(
    Object.create({ keyringRoot: 'not-a-valid-digest' }),
    unpinnedSummary
  );
  const reqWithUnpinnedSummary = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary: summaryWithInheritedKeyring,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    nonce: Uint8Array.from([5, 6, 7]),
    issuedAt: 100,
    expiresAt: 300,
  });
  assert.equal(Object.prototype.hasOwnProperty.call(reqWithUnpinnedSummary.summary, 'keyringRoot'), false);

  // Null/non-object builder inputs must throw domain errors rather than raw TypeError.
  assert.throws(() => createKnowledgeSyncRequestV1(null), /Malformed V5 sync request/i);
  assert.throws(() => createKnowledgeSyncResponseV1(null), /Malformed V5 sync response/i);

  // Malformed wantObjectIds must fail digest-list validation before requestId comparison.
  assert.throws(
    () =>
      verifyKnowledgeSyncRequestV5(
        { ...request, wantObjectIds: ['not-a-digest'] },
        {
          now: 150,
          expectedKeyringRoot: keyringRoot,
          resolveKey: () => peerPublicKey,
          verifySignature: () => true,
        }
      ),
    /Invalid V5 sync digest list/i
  );

  // Detached nonce or resolved key must fail closed.
  assert.throws(
    () =>
      verifyKnowledgeSyncRequestV5(
        { ...request, nonce: makeDetachedUint8Array() },
        {
          now: 150,
          expectedKeyringRoot: keyringRoot,
          resolveKey: () => peerPublicKey,
          verifySignature: () => true,
        }
      ),
    /Malformed V5 sync request/i
  );
  assert.throws(
    () =>
      verifyKnowledgeSyncRequestV5(request, {
        now: 150,
        expectedKeyringRoot: keyringRoot,
        resolveKey: () => makeDetachedUint8Array(),
        verifySignature: () => true,
      }),
    /signature verification failed/i
  );
});
