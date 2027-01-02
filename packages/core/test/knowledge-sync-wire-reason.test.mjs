import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  decodeCanonicalCbor,
  decodeKnowledgeSyncRequestV1,
  decodeKnowledgeSyncResponseV1,
  encodeKnowledgeSyncRequestV1,
  encodeKnowledgeSyncResponseV1,
  signKnowledgeSyncRequestWithEd25519,
  signKnowledgeSyncResponseWithEd25519,
} from '../dist/index.js';

async function makeSignedPair() {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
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
  const unsignedReq = createKnowledgeSyncRequestV1({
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
    unsignedReq,
    pair.privateKey,
    webcrypto
  );
  const unsignedRes = createKnowledgeSyncResponseV1({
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
    issuedAt: 120,
    expiresAt: 320,
  });
  const response = await signKnowledgeSyncResponseWithEd25519(
    unsignedRes,
    pair.privateKey,
    webcrypto
  );
  return { request, response };
}

test('decodeKnowledgeSyncRequestV1 names missing, unexpected, and malformed wire fields', async () => {
  const { request } = await makeSignedPair();
  const raw = decodeCanonicalCbor(encodeKnowledgeSyncRequestV1(request));

  assert.throws(
    () => decodeKnowledgeSyncRequestV1(canonicalCbor([1, 2, 3])),
    /Malformed V5 sync wire map\. sync request must be a CBOR map\./
  );

  const missingSender = { ...raw };
  delete missingSender.sender;
  assert.throws(
    () => decodeKnowledgeSyncRequestV1(canonicalCbor(missingSender)),
    /Malformed V5 sync wire fields\. sync request is missing "sender"\./
  );

  assert.throws(
    () =>
      decodeKnowledgeSyncRequestV1(canonicalCbor({ ...raw, extraKey: true })),
    /Malformed V5 sync wire fields\. sync request has unexpected field "extraKey"\./
  );

  assert.throws(
    () => decodeKnowledgeSyncRequestV1(canonicalCbor({ ...raw, version: 2 })),
    /Unsupported V5 sync wire version\. version must be 1\./
  );

  assert.throws(
    () =>
      decodeKnowledgeSyncRequestV1(
        canonicalCbor({ ...raw, kind: 'sync-response' })
      ),
    /Malformed V5 sync wire kind\. kind must be "sync-request"\./
  );

  assert.throws(
    () =>
      decodeKnowledgeSyncRequestV1(
        canonicalCbor({ ...raw, wantObjectIds: ['not-a-digest'] })
      ),
    /Invalid digest: not-a-digest\. wantObjectIds\[0\] must be a sha256 digest\./
  );

  for (const hostile of [
    'bad\nline',
    '\x1b[31mred\x1b[0m',
    'x'.repeat(50000),
  ]) {
    assert.throws(
      () =>
        decodeKnowledgeSyncRequestV1(
          canonicalCbor({ ...raw, wantObjectIds: [hostile] })
        ),
      (err) => {
        assert.match(
          err.message,
          /Invalid digest: \(unprintable\)\. wantObjectIds\[0\] must be a sha256 digest\./
        );
        assert.ok(!err.message.includes('\n'));
        assert.ok(!err.message.includes('\x1b'));
        assert.ok(err.message.length < 200);
        return true;
      }
    );
  }

  assert.throws(
    () =>
      decodeKnowledgeSyncRequestV1(
        canonicalCbor({ ...raw, nonce: 'not-bytes' })
      ),
    /Malformed V5 sync wire bytes\. nonce must be a Uint8Array\./
  );

  assert.throws(
    () =>
      decodeKnowledgeSyncRequestV1(
        canonicalCbor({
          ...raw,
          summary: { ...raw.summary, sequence: 'bad' },
        })
      ),
    /Malformed V5 sync wire integer\. summary\.sequence must be a safe integer\./
  );

  assert.throws(
    () =>
      decodeKnowledgeSyncRequestV1(
        canonicalCbor({
          ...raw,
          summary: {
            ...raw.summary,
            summaryRoot: 'sha256-' + '0'.repeat(64),
          },
        })
      ),
    /Malformed V5 sync summary wire value\. summary\.summaryRoot does not match the summary fields\./
  );

  assert.throws(
    () =>
      encodeKnowledgeSyncRequestV1({
        ...request,
        signature: new Uint8Array(0),
      }),
    /V5 sync request wire message must be signed\. signature must be a non-empty Uint8Array\./
  );
});

test('decodeKnowledgeSyncResponseV1 names invalid relation, summary, and signature fields', async () => {
  const { response } = await makeSignedPair();
  const raw = decodeCanonicalCbor(encodeKnowledgeSyncResponseV1(response));

  assert.throws(
    () =>
      decodeKnowledgeSyncResponseV1(
        canonicalCbor({ ...raw, relation: 'unknown' })
      ),
    /Malformed V5 sync wire relation\. relation must be "equal", "local-ahead", "remote-ahead", or "diverged"\./
  );

  assert.throws(
    () =>
      decodeKnowledgeSyncResponseV1(canonicalCbor({ ...raw, responder: '' })),
    /Malformed V5 sync wire text\. responder must be a non-empty string\./
  );

  const missingSummaryRoot = { ...raw, summary: { ...raw.summary } };
  delete missingSummaryRoot.summary.summaryRoot;
  assert.throws(
    () => decodeKnowledgeSyncResponseV1(canonicalCbor(missingSummaryRoot)),
    /Malformed V5 sync wire fields\. summary is missing "summaryRoot"\./
  );

  assert.throws(
    () =>
      encodeKnowledgeSyncResponseV1({
        ...response,
        signature: new Uint8Array(0),
      }),
    /V5 sync response wire message must be signed\. signature must be a non-empty Uint8Array\./
  );
});

test('sync wire encode and decode fail closed on revoked proxies and throwing signature getters', async () => {
  const { request, response } = await makeSignedPair();
  const revoked = Proxy.revocable(new Uint8Array(4), {});
  revoked.revoke();

  assert.throws(
    () => decodeKnowledgeSyncRequestV1(revoked.proxy),
    /Malformed V5 sync wire bytes\./
  );
  assert.throws(
    () => decodeKnowledgeSyncResponseV1(revoked.proxy),
    /Malformed V5 sync wire bytes\./
  );
  assert.throws(
    () =>
      encodeKnowledgeSyncRequestV1({ ...request, signature: revoked.proxy }),
    /Malformed V5 sync request|V5 sync request wire message must be signed/
  );
  assert.throws(
    () =>
      encodeKnowledgeSyncResponseV1({ ...response, signature: revoked.proxy }),
    /Malformed V5 sync response|V5 sync response wire message must be signed/
  );

  // Getter that returns valid bytes on payload snapshot, then throws or returns
  // a revoked Proxy on validateSignedRequest / validateSignedResponse.
  let reqReads = 0;
  const flipReq = {
    ...request,
    get signature() {
      reqReads += 1;
      if (reqReads === 1) return request.signature;
      return revoked.proxy;
    },
  };
  assert.throws(
    () => encodeKnowledgeSyncRequestV1(flipReq),
    /V5 sync request wire message must be signed\. signature must be a non-empty Uint8Array\./
  );

  let resReads = 0;
  const flipRes = {
    ...response,
    get signature() {
      resReads += 1;
      if (resReads === 1) return response.signature;
      throw new TypeError('sig-boom');
    },
  };
  assert.throws(
    () => encodeKnowledgeSyncResponseV1(flipRes),
    /V5 sync response wire message must be signed\. signature must be a non-empty Uint8Array\./
  );
});

test('sync wire encode and decode reject revoked top-level proxies and Proxy-wrapped Uint8Arrays with throwing length', async () => {
  const { request, response } = await makeSignedPair();
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();

  assert.throws(
    () => encodeKnowledgeSyncRequestV1(revokedObj.proxy),
    /Malformed V5 sync wire map\. sync request must be a CBOR map\./
  );
  assert.throws(
    () => encodeKnowledgeSyncResponseV1(revokedObj.proxy),
    /Malformed V5 sync wire map\. sync response must be a CBOR map\./
  );

  const throwingLenBytes = new Proxy(new Uint8Array(4), {
    get(target, prop, receiver) {
      if (prop === 'length' || prop === 'byteLength') {
        throw new Error('PROXY_LEN_BOOM');
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => decodeKnowledgeSyncRequestV1(throwingLenBytes),
    /Malformed V5 sync wire bytes\./
  );
  assert.throws(
    () => decodeKnowledgeSyncResponseV1(throwingLenBytes),
    /Malformed V5 sync wire bytes\./
  );

  let reqReads = 0;
  const proxySigReq = {
    ...request,
    get signature() {
      reqReads += 1;
      return reqReads === 1 ? request.signature : throwingLenBytes;
    },
  };
  assert.throws(
    () => encodeKnowledgeSyncRequestV1(proxySigReq),
    /V5 sync request wire message must be signed\. signature must be a non-empty Uint8Array\./
  );

  let resReads = 0;
  const proxySigRes = {
    ...response,
    get signature() {
      resReads += 1;
      return resReads === 1 ? response.signature : throwingLenBytes;
    },
  };
  assert.throws(
    () => encodeKnowledgeSyncResponseV1(proxySigRes),
    /V5 sync response wire message must be signed\. signature must be a non-empty Uint8Array\./
  );
});
