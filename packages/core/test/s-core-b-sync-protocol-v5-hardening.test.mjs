import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncResponseV5,
} from '../dist/index.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

function makeSummary() {
  const image = createKnowledgeImageV5({
    actor: 's-core-b-sync-proto',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('sync protocol fixture'),
        meta: { source: 'sync.txt' },
      },
    ],
  });
  return createKnowledgeSyncSummaryV1(image);
}

test('sync protocol rejects whitespace-only, NUL, and lone-surrogate identifiers, huge sparse digest lists, and zero-length detached buffers', () => {
  const summary = makeSummary();
  const baseReq = {
    version: 1,
    kind: 'sync-request',
    sender: 'peer-a',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'ed25519',
    nonce: new Uint8Array([1, 2, 3, 4]),
    issuedAt: 100,
    expiresAt: 200,
  };

  for (const badToken of ['   ', '\t\n', 'peer\u0000a', 'peer\ud800a', 'peer\udc00a']) {
    assert.throws(() => createKnowledgeSyncRequestV1({ ...baseReq, sender: badToken }));
    assert.throws(() => createKnowledgeSyncRequestV1({ ...baseReq, algorithm: badToken }));
    assert.throws(() => createKnowledgeSyncRequestV1({ ...baseReq, keyId: badToken }));
  }

  // Huge sparse digest arrays fail instantaneously.
  assert.throws(() =>
    createKnowledgeSyncRequestV1({ ...baseReq, wantObjectIds: new Array(10_000_000) })
  );
  assert.throws(() =>
    createKnowledgeSyncRequestV1({ ...baseReq, wantEventIds: new Array(10_000_000) })
  );
  assert.throws(() =>
    createKnowledgeSyncRequestV1({
      ...baseReq,
      summary: { ...summary, parents: new Array(10_000_000) },
    })
  );

  // Zero-length detached signature buffer must be rejected cleanly.
  const req = createKnowledgeSyncRequestV1(baseReq);
  const zeroBuf = new ArrayBuffer(0);
  const zeroDetached = new Uint8Array(zeroBuf);
  detachArrayBuffer(zeroBuf);
  assert.throws(() =>
    createKnowledgeSyncRequestV1({ ...baseReq, signature: zeroDetached })
  );

  // Response validation for bad tokens & sparse arrays
  assert.throws(() =>
    createKnowledgeSyncResponseV1({
      version: 1,
      kind: 'sync-response',
      request: req,
      responder: '   ',
      summary,
      relation: 'equal',
      objectIds: [],
      eventIds: [],
      algorithm: 'ed25519',
      issuedAt: 100,
      expiresAt: 200,
    })
  );
  assert.throws(() =>
    createKnowledgeSyncResponseV1({
      version: 1,
      kind: 'sync-response',
      request: req,
      responder: 'peer-b',
      summary,
      relation: 'equal',
      objectIds: new Array(10_000_000),
      eventIds: [],
      algorithm: 'ed25519',
      issuedAt: 100,
      expiresAt: 200,
    })
  );
});

test('sync verification invokes callbacks without leaking options as this and rejects malformed expectedKeyringRoot', () => {
  const summary = makeSummary();
  const req = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'peer-a',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'ed25519',
    nonce: new Uint8Array([1, 2, 3, 4]),
    issuedAt: 100,
    expiresAt: 200,
  });
  req.signature = new Uint8Array([9, 8, 7]);

  const seenThis = [];
  verifyKnowledgeSyncRequestV5(req, {
    now: 150,
    resolveKey() {
      seenThis.push(this);
      return new Uint8Array([1, 2, 3]);
    },
    verifySignature() {
      seenThis.push(this);
      return true;
    },
  });
  assert.deepEqual(seenThis, [undefined, undefined]);

  // Malformed expectedKeyringRoot throws digest validation error even if request omits keyringRoot
  assert.throws(() =>
    verifyKnowledgeSyncRequestV5(req, {
      now: 150,
      expectedKeyringRoot: 'not-a-digest',
      resolveKey: () => new Uint8Array([1, 2, 3]),
      verifySignature: () => true,
    })
  );

  const resp = createKnowledgeSyncResponseV1({
    version: 1,
    kind: 'sync-response',
    request: req,
    responder: 'peer-b',
    summary,
    relation: 'equal',
    objectIds: [],
    eventIds: [],
    algorithm: 'ed25519',
    issuedAt: 100,
    expiresAt: 200,
  });
  resp.signature = new Uint8Array([4, 5, 6]);
  assert.throws(() =>
    verifyKnowledgeSyncResponseV5(req, resp, {
      now: 150,
      expectedKeyringRoot: 'not-a-digest',
      resolveKey: () => new Uint8Array([1, 2, 3]),
      verifySignature: () => true,
    })
  );
});
