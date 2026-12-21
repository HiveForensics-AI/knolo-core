import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  decodeKnowledgeSyncRequestV1,
  decodeKnowledgeSyncResponseV1,
  encodeKnowledgeSyncRequestV1,
  encodeKnowledgeSyncResponseV1,
} from '../dist/index.js';

function makeSignedPair() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('sync wire hardening'),
        meta: {},
      },
    ],
  });
  const summary = createKnowledgeSyncSummaryV1(image);
  const request = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'peer-a',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    nonce: Uint8Array.from([1, 2, 3, 4]),
    issuedAt: 100,
    expiresAt: 500,
  });
  request.signature = Uint8Array.from([9, 8, 7, 6]);
  const response = createKnowledgeSyncResponseV1({
    version: 1,
    kind: 'sync-response',
    request,
    responder: 'peer-b',
    summary,
    relation: 'equal',
    objectIds: [],
    eventIds: [],
    algorithm: 'Ed25519',
    issuedAt: 120,
    expiresAt: 600,
  });
  response.signature = Uint8Array.from([5, 4, 3, 2]);
  return { request, response };
}

test('V5 sync wire decode rejects non-binary/numeric/forged/detached inputs and accepts cross-realm bytes', () => {
  const { request, response } = makeSignedPair();
  const reqBytes = encodeKnowledgeSyncRequestV1(request);
  const resBytes = encodeKnowledgeSyncResponseV1(response);

  // Non-binary inputs (including numbers that would allocate in new Uint8Array(n)) must be rejected.
  for (const bad of [
    1024,
    100_000_000,
    'abc',
    null,
    undefined,
    {},
    [1, 2, 3],
    Object.create(Uint8Array.prototype),
    Object.create(ArrayBuffer.prototype),
  ]) {
    assert.throws(() => decodeKnowledgeSyncRequestV1(bad), /wire bytes/i);
    assert.throws(() => decodeKnowledgeSyncResponseV1(bad), /wire bytes/i);
  }

  // Detached ArrayBuffer and detached Uint8Array must be rejected.
  const ab = reqBytes.buffer.slice(0);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => decodeKnowledgeSyncRequestV1(ab), /wire bytes/i);

  const ab2 = resBytes.buffer.slice(0);
  const detachedU8 = new Uint8Array(ab2);
  structuredClone(ab2, { transfer: [ab2] });
  assert.throws(() => decodeKnowledgeSyncResponseV1(detachedU8), /wire bytes/i);

  // Cross-realm Uint8Array must decode cleanly.
  const crossReq = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(reqBytes),
  });
  assert.equal(crossReq instanceof Uint8Array, false);
  assert.equal(
    decodeKnowledgeSyncRequestV1(crossReq).requestId,
    request.requestId
  );

  const crossRes = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(resBytes),
  });
  assert.equal(crossRes instanceof Uint8Array, false);
  assert.equal(
    decodeKnowledgeSyncResponseV1(crossRes).requestRoot,
    response.requestRoot
  );
});

test('V5 sync wire encode snapshots request/response once to block getter TOCTOU and forged signatures', () => {
  const { request, response } = makeSignedPair();

  // Forged Uint8Array prototype on signature must fail closed.
  const forgedSig = Object.create(Uint8Array.prototype);
  assert.equal(forgedSig instanceof Uint8Array, true);
  assert.throws(
    () => encodeKnowledgeSyncRequestV1({ ...request, signature: forgedSig }),
    /signed/i
  );
  assert.throws(
    () => encodeKnowledgeSyncResponseV1({ ...response, signature: forgedSig }),
    /signed/i
  );

  // Single-pass snapshot blocks a getter that flips signature from valid to empty between validation and CBOR encoding.
  let reqSigReads = 0;
  const toctouReq = { ...request };
  Object.defineProperty(toctouReq, 'signature', {
    enumerable: true,
    get() {
      reqSigReads += 1;
      return reqSigReads === 1 ? request.signature : new Uint8Array(0);
    },
  });
  const encodedReq = encodeKnowledgeSyncRequestV1(toctouReq);
  assert.equal(reqSigReads, 1);
  assert.deepEqual(
    decodeKnowledgeSyncRequestV1(encodedReq).signature,
    request.signature
  );

  let resSigReads = 0;
  const toctouRes = { ...response };
  Object.defineProperty(toctouRes, 'signature', {
    enumerable: true,
    get() {
      resSigReads += 1;
      return resSigReads === 1 ? response.signature : new Uint8Array(0);
    },
  });
  const encodedRes = encodeKnowledgeSyncResponseV1(toctouRes);
  assert.equal(resSigReads, 1);
  assert.deepEqual(
    decodeKnowledgeSyncResponseV1(encodedRes).signature,
    response.signature
  );
});
