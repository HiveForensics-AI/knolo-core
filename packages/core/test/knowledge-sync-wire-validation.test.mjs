import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncSummaryV1,
  decodeCanonicalCbor,
  decodeKnowledgeSyncRequestV1,
  decodeKnowledgeSyncResponseV1,
  encodeKnowledgeSyncRequestV1,
  encodeKnowledgeSyncResponseV1,
  signKnowledgeSyncRequestWithEd25519,
} from '../dist/index.js';

const NON_HEX_DIGEST = 'sha256-' + '0z'.repeat(32);
const UPPER_HEX_DIGEST = 'sha256-' + 'AA'.repeat(32);
const SIGNED_HEX_DIGEST = 'sha256-' + '-1'.repeat(32);

test('V5 sync wire codec enforces strict lowercase hex digests and binary byte-buffer inputs before size checks', async () => {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('sync-wire'), meta: {} },
    ],
  });
  const summary = createKnowledgeSyncSummaryV1(image);
  const validRequest = await signKnowledgeSyncRequestWithEd25519(
    createKnowledgeSyncRequestV1({
      version: 1,
      kind: 'sync-request',
      sender: 'peer-a',
      summary,
      wantObjectIds: [],
      wantEventIds: [],
      algorithm: 'Ed25519',
      keyId: 'k1',
      nonce: Uint8Array.from([1, 2, 3, 4]),
      issuedAt: 100,
      expiresAt: 200,
    }),
    pair.privateKey,
    webcrypto
  );
  const validWire = encodeKnowledgeSyncRequestV1(validRequest);
  assert.equal(decodeKnowledgeSyncRequestV1(validWire).sender, 'peer-a');

  // Plain JS arrays, integers (pre-check OOM vector), and non-Uint8Array TypedArrays must be rejected.
  for (const badInput of [
    Array.from(validWire),
    50_000_000,
    new Uint16Array(validWire),
    null,
    'wire',
  ]) {
    assert.throws(
      () => decodeKnowledgeSyncRequestV1(badInput),
      /Malformed V5 sync wire bytes/
    );
    assert.throws(
      () => decodeKnowledgeSyncResponseV1(badInput),
      /Malformed V5 sync wire bytes/
    );
  }

  // Non-hex, uppercase, and signed-prefix digests must fail closed in sync wire encode/decode.
  const decodedWire = decodeCanonicalCbor(validWire);
  for (const badDigest of [
    NON_HEX_DIGEST,
    UPPER_HEX_DIGEST,
    SIGNED_HEX_DIGEST,
  ]) {
    assert.throws(
      () =>
        decodeKnowledgeSyncRequestV1(
          canonicalCbor({ ...decodedWire, wantObjectIds: [badDigest] })
        ),
      /Invalid digest/i
    );
    assert.throws(
      () =>
        decodeKnowledgeSyncRequestV1(
          canonicalCbor({ ...decodedWire, requestId: badDigest })
        ),
      /Invalid digest/i
    );
    assert.throws(
      () =>
        encodeKnowledgeSyncRequestV1({
          ...validRequest,
          wantObjectIds: [badDigest],
        }),
      /Invalid digest|Invalid V5 sync|V5 sync request ID mismatch/i
    );

    const badResp = {
      version: 1,
      kind: 'sync-response',
      requestRoot: badDigest,
      responder: 'peer-b',
      summary,
      relation: 'equal',
      objectIds: [],
      eventIds: [],
      algorithm: 'Ed25519',
      keyId: 'k1',
      issuedAt: 100,
      expiresAt: 200,
      signature: new Uint8Array(64).fill(1),
    };
    assert.throws(
      () => encodeKnowledgeSyncResponseV1(badResp),
      /Invalid digest|Invalid V5 sync|Malformed V5 sync/i
    );
  }
});

test('V5 sync wire codec accepts cross-realm Uint8Array and ArrayBuffer inputs via intrinsic TypedArray brands and rejects detached buffers', async () => {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('cross-realm'),
        meta: {},
      },
    ],
  });
  const summary = createKnowledgeSyncSummaryV1(image);
  const validRequest = await signKnowledgeSyncRequestWithEd25519(
    createKnowledgeSyncRequestV1({
      version: 1,
      kind: 'sync-request',
      sender: 'peer-cross',
      summary,
      wantObjectIds: [],
      wantEventIds: [],
      algorithm: 'Ed25519',
      keyId: 'k1',
      nonce: Uint8Array.from([9, 8, 7, 6]),
      issuedAt: 100,
      expiresAt: 200,
    }),
    pair.privateKey,
    webcrypto
  );

  // Cross-realm Uint8Array signature in encodeKnowledgeSyncRequestV1.
  const crossRealmSig = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(validRequest.signature),
  });
  assert.equal(crossRealmSig instanceof Uint8Array, false);
  const wireFromCrossSig = encodeKnowledgeSyncRequestV1({
    ...validRequest,
    signature: crossRealmSig,
  });

  // Cross-realm Uint8Array wire input to decodeKnowledgeSyncRequestV1.
  const crossRealmWire = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(wireFromCrossSig),
  });
  assert.equal(crossRealmWire instanceof Uint8Array, false);
  assert.equal(
    decodeKnowledgeSyncRequestV1(crossRealmWire).sender,
    'peer-cross'
  );

  // Cross-realm ArrayBuffer wire input to decodeKnowledgeSyncRequestV1.
  const crossRealmBuf = vm.runInNewContext('Uint8Array.from(src).buffer', {
    src: Array.from(wireFromCrossSig),
  });
  assert.equal(crossRealmBuf instanceof ArrayBuffer, false);
  assert.equal(
    decodeKnowledgeSyncRequestV1(crossRealmBuf).sender,
    'peer-cross'
  );

  // Cross-realm Uint16Array must still be rejected.
  const crossRealmU16 = vm.runInNewContext('new Uint16Array([1, 2, 3])');
  assert.throws(
    () => decodeKnowledgeSyncRequestV1(crossRealmU16),
    /Malformed V5 sync wire bytes/
  );

  // Cross-realm Uint8Array signature in encodeKnowledgeSyncResponseV1.
  const validResp = {
    version: 1,
    kind: 'sync-response',
    requestRoot: validRequest.requestId,
    responder: 'peer-b',
    summary,
    relation: 'equal',
    objectIds: [],
    eventIds: [],
    algorithm: 'Ed25519',
    keyId: 'k1',
    issuedAt: 100,
    expiresAt: 200,
    signature: crossRealmSig,
  };
  const respWire = encodeKnowledgeSyncResponseV1(validResp);
  const crossRealmRespWire = vm.runInNewContext('Uint8Array.from(src)', {
    src: Array.from(respWire),
  });
  assert.equal(
    decodeKnowledgeSyncResponseV1(crossRealmRespWire).responder,
    'peer-b'
  );

  // Detached Uint8Array / ArrayBuffer must fail closed.
  const detachedBuf = new ArrayBuffer(16);
  const detachedView = new Uint8Array(detachedBuf);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  assert.throws(
    () => decodeKnowledgeSyncRequestV1(detachedView),
    /Malformed V5 sync wire bytes/
  );
  assert.throws(
    () => decodeKnowledgeSyncRequestV1(detachedBuf),
    /Malformed V5 sync wire bytes/
  );
  assert.throws(
    () =>
      encodeKnowledgeSyncRequestV1({
        ...validRequest,
        signature: detachedView,
      }),
    /must be signed/
  );
});
