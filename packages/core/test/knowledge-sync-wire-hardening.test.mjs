import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  decodeKnowledgeSyncRequestV1,
  decodeKnowledgeSyncResponseV1,
  encodeKnowledgeSyncRequestV1,
  encodeKnowledgeSyncResponseV1,
  signKnowledgeSyncRequestWithEd25519,
  signKnowledgeSyncResponseWithEd25519,
} from '../dist/index.js';

async function makeSignedFixtures() {
  const local = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const peer = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} },
    ],
  });
  const summary = createKnowledgeSyncSummaryV1(
    image,
    'sha256-' + 'a'.repeat(64)
  );
  const requestUnsigned = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'local-1',
    keyringRoot: summary.keyringRoot,
    nonce: Uint8Array.from([1, 2, 3, 4]),
    issuedAt: 100,
    expiresAt: 300,
  });
  const request = await signKnowledgeSyncRequestWithEd25519(
    requestUnsigned,
    local.privateKey,
    webcrypto
  );
  const responseUnsigned = createKnowledgeSyncResponseV1({
    version: 1,
    kind: 'sync-response',
    request,
    responder: 'peer',
    summary,
    relation: 'equal',
    objectIds: [],
    eventIds: [],
    algorithm: 'Ed25519',
    keyId: 'peer-1',
    keyringRoot: summary.keyringRoot,
    issuedAt: 110,
    expiresAt: 310,
  });
  const response = await signKnowledgeSyncResponseWithEd25519(
    responseUnsigned,
    peer.privateKey,
    webcrypto
  );
  return { request, response, summary };
}

test('encodeKnowledgeSyncRequestV1 reads request fields once (TOCTOU getter defense)', async () => {
  const { request } = await makeSignedFixtures();
  let sigReads = 0;
  let senderReads = 0;
  const evilRequest = {
    ...request,
    get signature() {
      sigReads += 1;
      return sigReads === 1 ? request.signature : new Uint8Array([0xff, 0xee]);
    },
    get sender() {
      senderReads += 1;
      return senderReads === 1 ? 'local' : 'peer-evil';
    },
  };

  const encoded = encodeKnowledgeSyncRequestV1(evilRequest);
  const decoded = decodeKnowledgeSyncRequestV1(encoded);
  assert.equal(sigReads, 1);
  assert.equal(senderReads, 1);
  assert.equal(decoded.sender, 'local');
  assert.deepEqual([...decoded.signature], [...request.signature]);
});

test('encodeKnowledgeSyncResponseV1 reads response fields once (TOCTOU getter defense)', async () => {
  const { response } = await makeSignedFixtures();
  let sigReads = 0;
  let responderReads = 0;
  const evilResponse = {
    ...response,
    get signature() {
      sigReads += 1;
      return sigReads === 1 ? response.signature : new Uint8Array([0xaa, 0xbb]);
    },
    get responder() {
      responderReads += 1;
      return responderReads === 1 ? 'peer' : 'peer-evil';
    },
  };

  const encoded = encodeKnowledgeSyncResponseV1(evilResponse);
  const decoded = decodeKnowledgeSyncResponseV1(encoded);
  assert.equal(sigReads, 1);
  assert.equal(responderReads, 1);
  assert.equal(decoded.responder, 'peer');
  assert.deepEqual([...decoded.signature], [...response.signature]);
});

test('decodeKnowledgeSyncRequestV1 and ResponseV1 reject non-byte inputs, non-Uint8Array views, and detached ArrayBuffers', () => {
  for (const bad of [
    null,
    undefined,
    42,
    'not-bytes',
    { length: 1024 * 1024 * 50 },
    new DataView(new ArrayBuffer(8)),
    new Int16Array(4),
  ]) {
    assert.throws(
      () => decodeKnowledgeSyncRequestV1(bad),
      /Malformed V5 sync wire bytes/
    );
    assert.throws(
      () => decodeKnowledgeSyncResponseV1(bad),
      /Malformed V5 sync wire bytes/
    );
  }

  if (typeof ArrayBuffer.prototype.transfer === 'function') {
    const ab = new ArrayBuffer(16);
    const view = new Uint8Array(ab);
    ab.transfer();
    assert.throws(
      () => decodeKnowledgeSyncRequestV1(ab),
      /Malformed V5 sync wire bytes/
    );
    assert.throws(
      () => decodeKnowledgeSyncRequestV1(view),
      /Malformed V5 sync wire bytes/
    );
    assert.throws(
      () => decodeKnowledgeSyncResponseV1(ab),
      /Malformed V5 sync wire bytes/
    );
  }
});

test('encodeKnowledgeSyncRequestV1 rejects Uint8Array subclass with spoofed length and detached signature buffer', async () => {
  const { request } = await makeSignedFixtures();
  class SpoofedBytes extends Uint8Array {
    get length() {
      return 4;
    }
    get byteLength() {
      return 4;
    }
  }
  const spoofedEmpty = new SpoofedBytes(0);
  assert.throws(
    () =>
      encodeKnowledgeSyncRequestV1({
        ...request,
        signature: spoofedEmpty,
      }),
    /must be signed|Malformed V5 sync/
  );

  if (typeof ArrayBuffer.prototype.transfer === 'function') {
    const ab = new ArrayBuffer(4);
    const sig = new Uint8Array(ab);
    sig.set([1, 2, 3, 4]);
    ab.transfer();
    assert.throws(
      () =>
        encodeKnowledgeSyncRequestV1({
          ...request,
          signature: sig,
        }),
      /Malformed V5 sync|must be signed/
    );
  }
});

test('decodeKnowledgeSyncRequestV1 rejects out-of-range bigint timestamps and encode rejects -0', async () => {
  const { request } = await makeSignedFixtures();
  const badBigint = canonicalCbor({
    algorithm: request.algorithm,
    expiresAt: request.expiresAt,
    issuedAt: BigInt(Number.MAX_SAFE_INTEGER) + 1n,
    keyId: request.keyId ?? null,
    keyringRoot: request.keyringRoot ?? null,
    kind: request.kind,
    nonce: request.nonce,
    requestId: request.requestId,
    sender: request.sender,
    signature: request.signature,
    summary: {
      commitDigest: request.summary.commitDigest,
      eventRoot: request.summary.eventRoot,
      keyringRoot: request.summary.keyringRoot ?? null,
      objectRoot: request.summary.objectRoot,
      parents: request.summary.parents,
      sequence: request.summary.sequence,
      stateRoot: request.summary.stateRoot,
      summaryRoot: request.summary.summaryRoot,
      version: request.summary.version,
    },
    version: request.version,
    wantEventIds: request.wantEventIds,
    wantObjectIds: request.wantObjectIds,
  });
  assert.throws(() => decodeKnowledgeSyncRequestV1(badBigint));

  assert.throws(() =>
    encodeKnowledgeSyncRequestV1({
      ...request,
      issuedAt: -0,
    })
  );
});
