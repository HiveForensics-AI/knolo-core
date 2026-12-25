import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
import {
  KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1,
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

async function makeSignedPair() {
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
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('wire-hardening'),
        meta: {},
      },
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
    keyringRoot: summary.keyringRoot,
    issuedAt: 100,
    expiresAt: 300,
  });
  const response = await signKnowledgeSyncResponseWithEd25519(
    responseUnsigned,
    peer.privateKey,
    webcrypto
  );
  return { image, request, response };
}

test('encodeKnowledgeSyncRequestV1 and encodeKnowledgeSyncResponseV1 snapshot inputs once to prevent getter TOCTOU', async () => {
  const { image, request, response } = await makeSignedPair();
  const objId = image.objects[0].id;

  let reqWantReads = 0;
  let reqSigReads = 0;
  const toctouRequest = {
    ...request,
    get wantObjectIds() {
      reqWantReads += 1;
      return reqWantReads === 1 ? [] : [objId];
    },
    get signature() {
      reqSigReads += 1;
      return reqSigReads === 1 ? request.signature : new Uint8Array([9, 9, 9]);
    },
  };
  const encodedReq = encodeKnowledgeSyncRequestV1(toctouRequest);
  assert.equal(reqWantReads, 1);
  assert.equal(reqSigReads, 1);
  const decodedReq = decodeKnowledgeSyncRequestV1(encodedReq);
  assert.deepEqual(decodedReq.wantObjectIds, []);
  assert.deepEqual([...decodedReq.signature], [...request.signature]);

  let resObjReads = 0;
  let resSigReads = 0;
  const toctouResponse = {
    ...response,
    get objectIds() {
      resObjReads += 1;
      return resObjReads === 1 ? [] : [objId];
    },
    get signature() {
      resSigReads += 1;
      return resSigReads === 1 ? response.signature : new Uint8Array([7, 7, 7]);
    },
  };
  const encodedRes = encodeKnowledgeSyncResponseV1(toctouResponse);
  assert.equal(resObjReads, 1);
  assert.equal(resSigReads, 1);
  const decodedRes = decodeKnowledgeSyncResponseV1(encodedRes);
  assert.deepEqual(decodedRes.objectIds, []);
  assert.deepEqual([...decodedRes.signature], [...response.signature]);
});

test('wire codec accepts cross-realm Uint8Array and ArrayBuffer inputs', async () => {
  const { request, response } = await makeSignedPair();
  const toCrossRealmU8 = (bytes) =>
    vm.runInNewContext('Uint8Array.from(src)', { src: Array.from(bytes) });

  const crossReq = {
    ...request,
    nonce: toCrossRealmU8(request.nonce),
    signature: toCrossRealmU8(request.signature),
  };
  const reqWire = encodeKnowledgeSyncRequestV1(crossReq);
  const crossReqWire = toCrossRealmU8(reqWire);
  const crossReqBuf = crossReqWire.buffer;
  assert.equal(
    decodeKnowledgeSyncRequestV1(crossReqWire).requestId,
    request.requestId
  );
  assert.equal(
    decodeKnowledgeSyncRequestV1(crossReqBuf).requestId,
    request.requestId
  );

  const crossRes = {
    ...response,
    signature: toCrossRealmU8(response.signature),
  };
  const resWire = encodeKnowledgeSyncResponseV1(crossRes);
  const crossResWire = toCrossRealmU8(resWire);
  assert.equal(
    decodeKnowledgeSyncResponseV1(crossResWire).requestRoot,
    response.requestRoot
  );
  assert.equal(
    decodeKnowledgeSyncResponseV1(crossResWire.buffer).requestRoot,
    response.requestRoot
  );
});

test('wire codec rejects detached buffers, non-Uint8Array views, and spoofed length subclasses', async () => {
  const { request, response } = await makeSignedPair();
  const reqWire = encodeKnowledgeSyncRequestV1(request);
  const resWire = encodeKnowledgeSyncResponseV1(response);

  const detachedReqBuf = reqWire.slice().buffer;
  const detachedReqView = new Uint8Array(detachedReqBuf);
  structuredClone(detachedReqBuf, { transfer: [detachedReqBuf] });
  assert.throws(
    () => decodeKnowledgeSyncRequestV1(detachedReqBuf),
    /Malformed V5 sync wire bytes/
  );
  assert.throws(
    () => decodeKnowledgeSyncRequestV1(detachedReqView),
    /Malformed V5 sync wire bytes/
  );

  const detachedResBuf = resWire.slice().buffer;
  const detachedResView = new Uint8Array(detachedResBuf);
  structuredClone(detachedResBuf, { transfer: [detachedResBuf] });
  assert.throws(
    () => decodeKnowledgeSyncResponseV1(detachedResView),
    /Malformed V5 sync wire bytes/
  );

  const detachedSigBuf = request.signature.slice().buffer;
  const detachedSigView = new Uint8Array(detachedSigBuf);
  structuredClone(detachedSigBuf, { transfer: [detachedSigBuf] });
  assert.throws(
    () =>
      encodeKnowledgeSyncRequestV1({
        ...request,
        signature: detachedSigView,
      }),
    /must be signed/
  );

  const zeroDetachedBuf = new ArrayBuffer(0);
  const zeroDetachedView = new Uint8Array(zeroDetachedBuf);
  structuredClone(zeroDetachedBuf, { transfer: [zeroDetachedBuf] });
  assert.throws(
    () =>
      encodeKnowledgeSyncResponseV1({
        ...response,
        signature: zeroDetachedView,
      }),
    /must be signed/
  );

  assert.throws(
    () => decodeKnowledgeSyncRequestV1(new DataView(reqWire.buffer)),
    /Malformed V5 sync wire bytes/
  );
  assert.throws(
    () => decodeKnowledgeSyncResponseV1(new Int32Array(4)),
    /Malformed V5 sync wire bytes/
  );
  assert.throws(
    () => decodeKnowledgeSyncRequestV1(null),
    /Malformed V5 sync wire bytes/
  );

  class SpoofedLengthUint8Array extends Uint8Array {
    get length() {
      return 1;
    }
  }
  const oversized = new SpoofedLengthUint8Array(
    KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1 + 1
  );
  assert.throws(() => decodeKnowledgeSyncRequestV1(oversized), /size limit/i);
  assert.throws(
    () =>
      decodeKnowledgeSyncResponseV1(
        new ArrayBuffer(KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1 + 1)
      ),
    /size limit/i
  );
});

test('wire encoder rejects prototype-stripped exotic built-ins, revoked proxies, and sparse digest arrays', async () => {
  const { request, response } = await makeSignedPair();
  const reparent = (target, proto, source) => {
    Object.setPrototypeOf(target, proto);
    return Object.assign(target, source);
  };
  const exotics = [
    reparent(new WeakRef({}), null, request),
    reparent(new FinalizationRegistry(() => {}), Object.prototype, request),
    reparent(new Error('x'), null, request),
    reparent(new Date(), null, request),
    reparent(new Map(), null, request),
  ];
  for (const exotic of exotics) {
    assert.throws(
      () => encodeKnowledgeSyncRequestV1(exotic),
      /Malformed V5 sync request/
    );
  }
  const revoked = Proxy.revocable(response, {});
  revoked.revoke();
  assert.throws(
    () => encodeKnowledgeSyncResponseV1(revoked.proxy),
    /Malformed V5 sync response/
  );

  const sparse = new Array(1);
  assert.throws(
    () =>
      encodeKnowledgeSyncRequestV1({
        ...request,
        wantObjectIds: sparse,
      }),
    /Malformed V5 sync request/
  );
});
