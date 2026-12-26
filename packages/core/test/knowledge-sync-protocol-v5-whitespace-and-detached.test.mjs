import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  syncRequestRootV1,
  syncResponseRootV1,
  verifyKnowledgeSyncRequestV5,
} from '../dist/index.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('sync-whitespace-detached'),
        meta: {},
      },
    ],
  });
  const keyringRoot = `sha256-${'a'.repeat(64)}`;
  const summary = createKnowledgeSyncSummaryV1(image, keyringRoot);
  const request = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'k1',
    keyringRoot,
    nonce: Uint8Array.from([1, 2, 3, 4]),
    issuedAt: 10,
    expiresAt: 300,
  });
  request.signature = Uint8Array.from([9, 8, 7, 6]);
  const response = createKnowledgeSyncResponseV1({
    request,
    version: 1,
    kind: 'sync-response',
    responder: 'remote',
    summary,
    relation: 'equal',
    objectIds: [],
    eventIds: [],
    algorithm: 'Ed25519',
    keyId: 'k2',
    keyringRoot,
    issuedAt: 10,
    expiresAt: 300,
  });
  response.signature = Uint8Array.from([5, 4, 3, 2]);
  return { keyringRoot, summary, request, response };
}

function makeDetachedZeroUint8Array() {
  const buf = new ArrayBuffer(0);
  const view = new Uint8Array(buf);
  structuredClone(buf, { transfer: [buf] });
  return view;
}

test('V5 sync protocol rejects whitespace-only sender, responder, algorithm, and keyId', () => {
  const { keyringRoot, summary, request } = makeFixture();
  const baseReq = {
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'k1',
    keyringRoot,
    nonce: Uint8Array.from([1, 2, 3]),
    issuedAt: 10,
    expiresAt: 300,
  };
  assert.throws(
    () => createKnowledgeSyncRequestV1({ ...baseReq, sender: '   ' }),
    /Malformed V5 sync request/i
  );
  assert.throws(
    () => createKnowledgeSyncRequestV1({ ...baseReq, algorithm: '\t\n' }),
    /Malformed V5 sync request/i
  );
  assert.throws(
    () => createKnowledgeSyncRequestV1({ ...baseReq, keyId: '  ' }),
    /Malformed V5 sync request/i
  );

  const baseRes = {
    request,
    version: 1,
    kind: 'sync-response',
    responder: 'remote',
    summary,
    relation: 'equal',
    objectIds: [],
    eventIds: [],
    algorithm: 'Ed25519',
    keyId: 'k2',
    keyringRoot,
    issuedAt: 10,
    expiresAt: 300,
  };
  assert.throws(
    () => createKnowledgeSyncResponseV1({ ...baseRes, responder: '  \t ' }),
    /Malformed V5 sync response/i
  );
  assert.throws(
    () => createKnowledgeSyncResponseV1({ ...baseRes, algorithm: '   ' }),
    /Malformed V5 sync response/i
  );
  assert.throws(
    () => createKnowledgeSyncResponseV1({ ...baseRes, keyId: '\n ' }),
    /Malformed V5 sync response/i
  );
});

test('V5 sync protocol rejects zero-length detached ArrayBuffer views in signatures and keys', () => {
  const { keyringRoot, request, response } = makeFixture();
  assert.throws(
    () => syncRequestRootV1({ ...request, signature: makeDetachedZeroUint8Array() }),
    /Malformed V5 sync request/i
  );
  assert.throws(
    () => syncResponseRootV1({ ...response, signature: makeDetachedZeroUint8Array() }),
    /Malformed V5 sync response/i
  );
  assert.throws(
    () =>
      verifyKnowledgeSyncRequestV5(request, {
        now: 20,
        expectedKeyringRoot: keyringRoot,
        resolveKey: () => makeDetachedZeroUint8Array(),
        verifySignature: () => true,
      }),
    /signature verification failed/i
  );
});
