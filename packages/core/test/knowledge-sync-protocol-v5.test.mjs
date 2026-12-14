import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  canonicalCbor,
  decodeKnowledgeSyncRequestV1,
  decodeKnowledgeSyncResponseV1,
  encodeKnowledgeSyncRequestV1,
  encodeKnowledgeSyncResponseV1,
  KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1,
  exchangeKnowledgeSyncOverTransportWithEd25519,
  signKnowledgeSyncRequestWithEd25519,
  signKnowledgeSyncResponseWithEd25519,
  syncRequestRootV1,
  syncResponseRootV1,
  syncSummaryRootV1,
  KnowledgeSyncReplayCacheV1,
  verifyKnowledgeSyncExchangeWithEd25519,
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncRequestWithEd25519,
  verifyKnowledgeSyncResponseV5,
  verifyKnowledgeSyncResponseV5Async,
  verifyKnowledgeSyncResponseWithEd25519,
} from '../dist/index.js';

async function makeKey() {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  return { pair, publicKey: new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey)) };
}

test('V5 signed sync request/response exchange is root-bound and fail-closed', async () => {
  const local = await makeKey();
  const peer = await makeKey();
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
  const summary = createKnowledgeSyncSummaryV1(image, 'sha256-' + 'a'.repeat(64));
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
  const request = await signKnowledgeSyncRequestWithEd25519(requestUnsigned, local.pair.privateKey, webcrypto);
  const keyring = { keyringRoot: summary.keyringRoot, keys: [{ principal: 'local', keyId: 'local-1', publicKey: local.publicKey }, { principal: 'peer', keyId: 'peer-1', publicKey: peer.publicKey }] };
  await verifyKnowledgeSyncRequestWithEd25519(request, keyring, 150, webcrypto);
  assert.match(syncRequestRootV1(request), /^sha256-[0-9a-f]{64}$/);
  const requestWire = encodeKnowledgeSyncRequestV1(request);
  assert.deepEqual([...requestWire], [...encodeKnowledgeSyncRequestV1(request)]);
  const decodedRequest = decodeKnowledgeSyncRequestV1(requestWire);
  await verifyKnowledgeSyncRequestWithEd25519(decodedRequest, keyring, 150, webcrypto);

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
  const response = await signKnowledgeSyncResponseWithEd25519(responseUnsigned, peer.pair.privateKey, webcrypto);
  await verifyKnowledgeSyncResponseWithEd25519(request, response, keyring, 150, webcrypto);
  assert.match(syncResponseRootV1(response), /^sha256-[0-9a-f]{64}$/);
  const responseWire = encodeKnowledgeSyncResponseV1(response);
  const decodedResponse = decodeKnowledgeSyncResponseV1(responseWire);
  await verifyKnowledgeSyncResponseWithEd25519(decodedRequest, decodedResponse, keyring, 150, webcrypto);
  let transportCalls = 0;
  const transportCache = new KnowledgeSyncReplayCacheV1();
  const exchanged = await exchangeKnowledgeSyncOverTransportWithEd25519(request, keyring, transportCache, {
    request: (requestBytes) => {
      transportCalls += 1;
      assert.deepEqual([...decodeKnowledgeSyncRequestV1(requestBytes).nonce], [1, 2, 3, 4]);
      return responseWire;
    },
  }, 150, webcrypto);
  assert.equal(transportCalls, 1);
  assert.equal(exchanged.response.requestRoot, syncRequestRootV1(request));
  await assert.rejects(() => exchangeKnowledgeSyncOverTransportWithEd25519(request, keyring, transportCache, { request: () => responseWire }, 150, webcrypto), /replay/i);
  assert.equal(transportCalls, 1);

  const tampered = { ...response, objectIds: [image.objects[0].id] };
  const replayCache = new KnowledgeSyncReplayCacheV1({ maxEntries: 2 });
  await assert.rejects(() => verifyKnowledgeSyncExchangeWithEd25519(request, tampered, keyring, 150, replayCache, webcrypto), /signature/i);
  assert.equal(replayCache.size, 0);
  await verifyKnowledgeSyncExchangeWithEd25519(request, response, keyring, 150, replayCache, webcrypto);
  assert.equal(replayCache.size, 1);
  await assert.rejects(() => verifyKnowledgeSyncExchangeWithEd25519(request, response, keyring, 150, replayCache, webcrypto), /replay/i);
  assert.equal(replayCache.has(request.requestId, 150), true);
  assert.equal(replayCache.has(request.requestId, 300), false);

  await assert.rejects(() => verifyKnowledgeSyncResponseWithEd25519(request, tampered, keyring, 150, webcrypto), /signature/i);
  await assert.rejects(() => verifyKnowledgeSyncRequestWithEd25519(request, { ...keyring, keyringRoot: 'sha256-' + 'b'.repeat(64) }, 150, webcrypto), /keyring root mismatch/i);
  await assert.rejects(() => verifyKnowledgeSyncRequestWithEd25519(request, keyring, 300, webcrypto), /validity window/i);
  assert.throws(() => decodeKnowledgeSyncRequestV1(canonicalCbor({ ...request, unexpected: true })), /wire fields/i);
  assert.throws(() => decodeKnowledgeSyncResponseV1(new Uint8Array(KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1 + 1)), /size limit/i);
  const failedTransportCache = new KnowledgeSyncReplayCacheV1();
  const corruptWire = responseWire.slice();
  corruptWire[corruptWire.length - 1] ^= 1;
  await assert.rejects(() => exchangeKnowledgeSyncOverTransportWithEd25519(request, keyring, failedTransportCache, { request: () => corruptWire }, 150, webcrypto));
  assert.equal(failedTransportCache.size, 0);
});

test('V5 sync replay cache fails closed at capacity and prunes expired entries', () => {
  const cache = new KnowledgeSyncReplayCacheV1({ maxEntries: 1 });
  const first = 'sha256-' + '1'.repeat(64);
  const second = 'sha256-' + '2'.repeat(64);
  cache.acceptVerifiedRequest({ requestId: first, expiresAt: 10 }, 5);
  assert.throws(() => cache.acceptVerifiedRequest({ requestId: first, expiresAt: 10 }, 5), /replay/i);
  assert.throws(() => cache.acceptVerifiedRequest({ requestId: second, expiresAt: 20 }, 5), /capacity/i);
  cache.acceptVerifiedRequest({ requestId: second, expiresAt: 20 }, 10);
  assert.equal(cache.size, 1);
});

test('V5 sync protocol fails closed on omitted keyringRoot when pinned, malformed key timestamps, shadowed duplicate keys, and forged summary/requestId', async () => {
  const local = await makeKey();
  const peer = await makeKey();
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
  const pinnedKeyringRoot = 'sha256-' + 'a'.repeat(64);
  const summary = createKnowledgeSyncSummaryV1(image, pinnedKeyringRoot);
  const unpinnedRequest = await signKnowledgeSyncRequestWithEd25519(
    createKnowledgeSyncRequestV1({
      version: 1,
      kind: 'sync-request',
      sender: 'local',
      summary,
      wantObjectIds: [],
      wantEventIds: [],
      algorithm: 'Ed25519',
      keyId: 'local-1',
      nonce: Uint8Array.from([1, 2, 3, 4]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    local.pair.privateKey,
    webcrypto
  );
  const unpinnedResponse = await signKnowledgeSyncResponseWithEd25519(
    createKnowledgeSyncResponseV1({
      request: unpinnedRequest,
      version: 1,
      kind: 'sync-response',
      responder: 'peer',
      summary,
      relation: 'equal',
      objectIds: [],
      eventIds: [],
      algorithm: 'Ed25519',
      keyId: 'peer-1',
      issuedAt: 100,
      expiresAt: 300,
    }),
    peer.pair.privateKey,
    webcrypto
  );

  const pinnedKeyring = {
    keyringRoot: pinnedKeyringRoot,
    keys: [
      { principal: 'local', keyId: 'local-1', publicKey: local.publicKey },
      { principal: 'peer', keyId: 'peer-1', publicKey: peer.publicKey },
    ],
  };

  // Unpinned keyring accepts unpinned request/response.
  await verifyKnowledgeSyncRequestWithEd25519(unpinnedRequest, { keys: pinnedKeyring.keys }, 150, webcrypto);
  await verifyKnowledgeSyncResponseWithEd25519(unpinnedRequest, unpinnedResponse, { keys: pinnedKeyring.keys }, 150, webcrypto);

  // Pinned keyring must reject request or response omitting keyringRoot (sync, async, and exchange).
  assert.throws(
    () =>
      verifyKnowledgeSyncRequestV5(unpinnedRequest, {
        now: 150,
        expectedKeyringRoot: pinnedKeyringRoot,
        resolveKey: () => local.publicKey,
        verifySignature: () => true,
      }),
    /keyring root mismatch/i
  );
  await assert.rejects(
    () => verifyKnowledgeSyncRequestWithEd25519(unpinnedRequest, pinnedKeyring, 150, webcrypto),
    /keyring root mismatch/i
  );
  assert.throws(
    () =>
      verifyKnowledgeSyncResponseV5(unpinnedRequest, unpinnedResponse, {
        now: 150,
        expectedKeyringRoot: pinnedKeyringRoot,
        resolveKey: () => peer.publicKey,
        verifySignature: () => true,
      }),
    /keyring root mismatch/i
  );
  await assert.rejects(
    () => verifyKnowledgeSyncResponseWithEd25519(unpinnedRequest, unpinnedResponse, pinnedKeyring, 150, webcrypto),
    /keyring root mismatch/i
  );
  const pinnedCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () => verifyKnowledgeSyncExchangeWithEd25519(unpinnedRequest, unpinnedResponse, pinnedKeyring, 150, pinnedCache, webcrypto),
    /keyring root mismatch/i
  );
  assert.equal(pinnedCache.size, 0);

  // When request omits keyringRoot, a response setting a different keyringRoot must also be rejected.
  const pinnedResponseForUnpinnedRequest = await signKnowledgeSyncResponseWithEd25519(
    createKnowledgeSyncResponseV1({
      request: unpinnedRequest,
      version: 1,
      kind: 'sync-response',
      responder: 'peer',
      summary,
      relation: 'equal',
      objectIds: [],
      eventIds: [],
      algorithm: 'Ed25519',
      keyId: 'peer-1',
      keyringRoot: pinnedKeyringRoot,
      issuedAt: 100,
      expiresAt: 300,
    }),
    peer.pair.privateKey,
    webcrypto
  );
  await assert.rejects(
    () => verifyKnowledgeSyncResponseWithEd25519(unpinnedRequest, pinnedResponseForUnpinnedRequest, pinnedKeyring, 150, webcrypto),
    /keyring root mismatch/i
  );

  // Pinned request + response for Ed25519 key validation checks.
  const pinnedRequest = await signKnowledgeSyncRequestWithEd25519(
    createKnowledgeSyncRequestV1({
      version: 1,
      kind: 'sync-request',
      sender: 'local',
      summary,
      wantObjectIds: [],
      wantEventIds: [],
      algorithm: 'Ed25519',
      keyId: 'local-1',
      keyringRoot: pinnedKeyringRoot,
      nonce: Uint8Array.from([5, 6, 7, 8]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    local.pair.privateKey,
    webcrypto
  );
  const pinnedResponse = await signKnowledgeSyncResponseWithEd25519(
    createKnowledgeSyncResponseV1({
      request: pinnedRequest,
      version: 1,
      kind: 'sync-response',
      responder: 'peer',
      summary,
      relation: 'equal',
      objectIds: [],
      eventIds: [],
      algorithm: 'Ed25519',
      keyId: 'peer-1',
      keyringRoot: pinnedKeyringRoot,
      issuedAt: 100,
      expiresAt: 300,
    }),
    peer.pair.privateKey,
    webcrypto
  );

  for (const [label, overrides, expected] of [
    ['notBefore=-Infinity', { notBefore: Number.NEGATIVE_INFINITY }, /notBefore is malformed/],
    ['notBefore=null', { notBefore: null }, /notBefore is malformed/],
    ['notBefore=-1', { notBefore: -1 }, /notBefore is malformed/],
    ['notBefore=50.5', { notBefore: 50.5 }, /notBefore is malformed/],
    ['notAfter=Infinity', { notAfter: Number.POSITIVE_INFINITY }, /notAfter is malformed/],
    ['notAfter=string', { notAfter: '999999' }, /notAfter is malformed/],
    ['revokedAt=Infinity', { revokedAt: Number.POSITIVE_INFINITY }, /revokedAt is malformed/],
    ['revokedAt=string', { revokedAt: '999999' }, /revokedAt is malformed/],
    ['notBefore>=notAfter', { notBefore: 200, notAfter: 200 }, /notBefore must be before notAfter/],
  ]) {
    const badKeyring = {
      keyringRoot: pinnedKeyringRoot,
      keys: [
        { principal: 'local', keyId: 'local-1', publicKey: local.publicKey, ...overrides },
        { principal: 'peer', keyId: 'peer-1', publicKey: peer.publicKey },
      ],
    };
    const cache = new KnowledgeSyncReplayCacheV1();
    await assert.rejects(
      () => verifyKnowledgeSyncExchangeWithEd25519(pinnedRequest, pinnedResponse, badKeyring, 150, cache, webcrypto),
      expected,
      `expected rejection for ${label}`
    );
    assert.equal(cache.size, 0);
  }

  // Shadowed duplicate (principal, keyId) with a revoked or malformed sibling must fail closed.
  for (const sibling of [
    { principal: 'local', keyId: 'local-1', publicKey: new Uint8Array(16) },
    { principal: 'local', keyId: 'local-1', publicKey: local.publicKey, revokedAt: 100 },
  ]) {
    const dupKeyring = {
      keyringRoot: pinnedKeyringRoot,
      keys: [
        { principal: 'local', keyId: 'local-1', publicKey: local.publicKey },
        sibling,
        { principal: 'peer', keyId: 'peer-1', publicKey: peer.publicKey },
      ],
    };
    await assert.rejects(
      () => verifyKnowledgeSyncRequestWithEd25519(pinnedRequest, dupKeyring, 150, webcrypto),
      /signature verification failed/i
    );
  }

  // Malformed sync summaries with recomputed summaryRoot must fail closed.
  for (const badSummaryFields of [
    { sequence: 0 },
    { sequence: -1 },
    { stateRoot: 'not-a-digest' },
    { parents: [image.commitDigest, image.commitDigest] },
  ]) {
    const badSummaryBody = {
      version: 1,
      stateRoot: summary.stateRoot,
      commitDigest: summary.commitDigest,
      sequence: summary.sequence,
      parents: summary.parents,
      objectRoot: summary.objectRoot,
      eventRoot: summary.eventRoot,
      keyringRoot: summary.keyringRoot,
      ...badSummaryFields,
    };
    const badSummary = { ...badSummaryBody, summaryRoot: syncSummaryRootV1(badSummaryBody) };
    assert.throws(
      () =>
        createKnowledgeSyncRequestV1({
          version: 1,
          kind: 'sync-request',
          sender: 'local',
          summary: badSummary,
          wantObjectIds: [],
          wantEventIds: [],
          algorithm: 'Ed25519',
          keyId: 'local-1',
          keyringRoot: pinnedKeyringRoot,
          nonce: Uint8Array.from([9, 9]),
          issuedAt: 100,
          expiresAt: 300,
        }),
      /summary|digest/i
    );
  }

  // Wire decode must reject a forged requestId that does not match the request body.
  const forgedWireRequest = {
    algorithm: pinnedRequest.algorithm,
    expiresAt: pinnedRequest.expiresAt,
    issuedAt: pinnedRequest.issuedAt,
    keyId: pinnedRequest.keyId ?? null,
    keyringRoot: pinnedRequest.keyringRoot ?? null,
    kind: pinnedRequest.kind,
    nonce: pinnedRequest.nonce,
    requestId: 'sha256-' + 'f'.repeat(64),
    sender: pinnedRequest.sender,
    signature: pinnedRequest.signature,
    summary: {
      commitDigest: pinnedRequest.summary.commitDigest,
      eventRoot: pinnedRequest.summary.eventRoot,
      keyringRoot: pinnedRequest.summary.keyringRoot ?? null,
      objectRoot: pinnedRequest.summary.objectRoot,
      parents: pinnedRequest.summary.parents,
      sequence: pinnedRequest.summary.sequence,
      stateRoot: pinnedRequest.summary.stateRoot,
      summaryRoot: pinnedRequest.summary.summaryRoot,
      version: pinnedRequest.summary.version,
    },
    version: pinnedRequest.version,
    wantEventIds: pinnedRequest.wantEventIds,
    wantObjectIds: pinnedRequest.wantObjectIds,
  };
  assert.throws(() => decodeKnowledgeSyncRequestV1(canonicalCbor(forgedWireRequest)), /request ID mismatch/i);
});

test('V5 sync protocol rejects negative and -0 timestamps, non-objects, and unsigned messages in root/response checks', async () => {
  const local = await makeKey();
  const peer = await makeKey();
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const summary = createKnowledgeSyncSummaryV1(image, keyringRoot);

  const baseRequestInput = {
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'local-1',
    keyringRoot,
    nonce: Uint8Array.from([11, 12, 13]),
    issuedAt: 100,
    expiresAt: 300,
  };

  // Negative and -0 validity windows must fail closed on request creation.
  for (const [label, windowOverrides] of [
    ['negative window', { issuedAt: -10, expiresAt: -5 }],
    ['negative issuedAt', { issuedAt: -1, expiresAt: 10 }],
    ['negative zero issuedAt', { issuedAt: -0, expiresAt: 10 }],
  ]) {
    assert.throws(
      () => createKnowledgeSyncRequestV1({ ...baseRequestInput, ...windowOverrides }),
      /window/i,
      `expected request rejection for ${label}`
    );
  }

  // Non-object inputs fail cleanly.
  assert.throws(() => createKnowledgeSyncRequestV1(null), /Malformed V5 sync request/);
  assert.throws(() => createKnowledgeSyncResponseV1(null), /Malformed V5 sync response/);

  // Unsigned requests must not produce a syncRequestRootV1 or bind responses.
  const unsignedRequest = createKnowledgeSyncRequestV1({ ...baseRequestInput, issuedAt: 0, expiresAt: 300 });
  assert.throws(() => syncRequestRootV1(unsignedRequest), /Malformed V5 sync request/);
  assert.throws(
    () =>
      createKnowledgeSyncResponseV1({
        request: unsignedRequest,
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
    /Malformed V5 sync request/
  );

  const signedRequest = await signKnowledgeSyncRequestWithEd25519(unsignedRequest, local.pair.privateKey, webcrypto);
  const unsignedResponse = createKnowledgeSyncResponseV1({
    request: signedRequest,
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
  });

  // Unsigned response must not produce a syncResponseRootV1.
  assert.throws(() => syncResponseRootV1(unsignedResponse), /Malformed V5 sync response/);

  // Negative and -0 response windows must fail closed.
  for (const [label, windowOverrides] of [
    ['negative response window', { issuedAt: -20, expiresAt: -5 }],
    ['negative zero response issuedAt', { issuedAt: -0, expiresAt: 10 }],
  ]) {
    assert.throws(
      () =>
        createKnowledgeSyncResponseV1({
          request: signedRequest,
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
          ...windowOverrides,
        }),
      /window/i,
      `expected response rejection for ${label}`
    );
  }

  const signedResponse = await signKnowledgeSyncResponseWithEd25519(unsignedResponse, peer.pair.privateKey, webcrypto);

  // Negative and -0 `now` must fail closed during request and response verification.
  for (const badNow of [-1, -0]) {
    assert.throws(
      () =>
        verifyKnowledgeSyncRequestV5(signedRequest, {
          now: badNow,
          expectedKeyringRoot: keyringRoot,
          resolveKey: () => local.publicKey,
          verifySignature: () => true,
        }),
      /validity window/i
    );
    assert.throws(
      () =>
        verifyKnowledgeSyncResponseV5(signedRequest, signedResponse, {
          now: badNow,
          expectedKeyringRoot: keyringRoot,
          resolveKey: () => peer.publicKey,
          verifySignature: () => true,
        }),
      /validity window/i
    );
  }

  // Response verification must reject an unsigned request (both sync and async paths).
  const strippedRequest = { ...signedRequest, signature: new Uint8Array() };
  assert.throws(
    () =>
      verifyKnowledgeSyncResponseV5(strippedRequest, signedResponse, {
        now: 150,
        expectedKeyringRoot: keyringRoot,
        resolveKey: () => peer.publicKey,
        verifySignature: () => true,
      }),
    /Malformed V5 sync request/
  );
  await assert.rejects(
    () =>
      verifyKnowledgeSyncResponseV5Async(strippedRequest, signedResponse, {
        now: 150,
        expectedKeyringRoot: keyringRoot,
        resolveKey: () => peer.publicKey,
        verifySignature: () => true,
      }),
    /Malformed V5 sync request/
  );
});
