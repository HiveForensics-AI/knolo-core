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

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

async function makeSignedMessages() {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('wire'), meta: {} },
    ],
  });
  const summary = createKnowledgeSyncSummaryV1(
    image,
    'sha256-' + 'a'.repeat(64)
  );
  const req = await signKnowledgeSyncRequestWithEd25519(
    createKnowledgeSyncRequestV1({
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
    }),
    pair.privateKey,
    webcrypto
  );
  const res = await signKnowledgeSyncResponseWithEd25519(
    createKnowledgeSyncResponseV1({
      request: req,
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
    }),
    pair.privateKey,
    webcrypto
  );
  return { req, res };
}

test('encodeKnowledgeSyncRequestV1 and encodeKnowledgeSyncResponseV1 snapshot fields once without TOCTOU', async () => {
  const { req, res } = await makeSignedMessages();

  let reqSigReads = 0;
  const trackedReq = { ...req };
  Object.defineProperty(trackedReq, 'signature', {
    enumerable: true,
    get() {
      reqSigReads += 1;
      return reqSigReads === 1 ? req.signature : new Uint8Array([0xff]);
    },
  });
  const reqWire = encodeKnowledgeSyncRequestV1(trackedReq);
  assert.equal(reqSigReads, 1);
  assert.deepEqual(
    [...decodeKnowledgeSyncRequestV1(reqWire).signature],
    [...req.signature]
  );

  let resSigReads = 0;
  const trackedRes = { ...res };
  Object.defineProperty(trackedRes, 'signature', {
    enumerable: true,
    get() {
      resSigReads += 1;
      return resSigReads === 1 ? res.signature : new Uint8Array([0xee]);
    },
  });
  const resWire = encodeKnowledgeSyncResponseV1(trackedRes);
  assert.equal(resSigReads, 1);
  assert.deepEqual(
    [...decodeKnowledgeSyncResponseV1(resWire).signature],
    [...res.signature]
  );
});

test('wire decoders reject non-binary inputs, detached buffers, and unsafe bigint/negative-zero integers', async () => {
  const { req, res } = await makeSignedMessages();

  const detachedZero = detachArrayBuffer(new ArrayBuffer(0));
  const backing = new ArrayBuffer(8);
  const detachedView = new Uint8Array(backing);
  detachArrayBuffer(backing);
  const fakeUint8 = Object.create(Uint8Array.prototype);

  for (const bad of [
    null,
    undefined,
    100,
    'bytes',
    [1, 2, 3],
    new Uint16Array(4),
    new DataView(new ArrayBuffer(8)),
    fakeUint8,
    detachedZero,
    detachedView,
  ]) {
    assert.throws(() => decodeKnowledgeSyncRequestV1(bad));
    assert.throws(() => decodeKnowledgeSyncResponseV1(bad));
  }

  // Unsafe bigint that silently rounds to MAX_SAFE_INTEGER via Number() must be rejected.
  const cborUnsafeBigint = canonicalCbor({
    algorithm: req.algorithm,
    expiresAt: BigInt(Number.MAX_SAFE_INTEGER) + 2n,
    issuedAt: req.issuedAt,
    keyId: req.keyId ?? null,
    keyringRoot: req.keyringRoot ?? null,
    kind: req.kind,
    nonce: req.nonce,
    requestId: req.requestId,
    sender: req.sender,
    signature: req.signature,
    summary: { ...req.summary, keyringRoot: req.summary.keyringRoot ?? null },
    version: req.version,
    wantEventIds: req.wantEventIds,
    wantObjectIds: req.wantObjectIds,
  });
  assert.throws(() => decodeKnowledgeSyncRequestV1(cborUnsafeBigint), /integer/i);

  // Reject -0 timestamps/sequence and prototype-stripped Error inputs.
  assert.throws(
    () => encodeKnowledgeSyncRequestV1({ ...req, issuedAt: -0 }),
    /integer/i
  );
  assert.throws(
    () => encodeKnowledgeSyncResponseV1({ ...res, expiresAt: -0 }),
    /integer/i
  );

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  Object.assign(strippedError, req);
  assert.throws(() => encodeKnowledgeSyncRequestV1(strippedError));

  // Uppercase hex digest rejected.
  assert.throws(
    () =>
      encodeKnowledgeSyncRequestV1({
        ...req,
        requestId: req.requestId.toUpperCase(),
      }),
    /digest/i
  );
});
