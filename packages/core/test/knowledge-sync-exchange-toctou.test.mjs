import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  KnowledgeSyncReplayCacheV1,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  deserializeKnowledgeSyncReplayStateV1,
  encodeKnowledgeSyncResponseV1,
  exchangeKnowledgeSyncImageOverTransportV5,
  exchangeKnowledgeSyncOverTransportV5,
  serializeKnowledgeSyncReplayStateV1,
  verifyKnowledgeSyncExchangeV5,
  verifyKnowledgeSyncExchangeV5Async,
} from '../dist/index.js';

const DIGEST_A = `sha256-${'a'.repeat(64)}`;
const DIGEST_B = `sha256-${'b'.repeat(64)}`;
const KEYRING_ROOT = `sha256-${'c'.repeat(64)}`;

function makeFixture() {
  const base = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} },
    ],
  });
  const remote = createKnowledgeImageV5({
    baseImage: base,
    actor: 'remote',
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('remote'), meta: {} },
    ],
  });
  const request = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary: createKnowledgeSyncSummaryV1(base, KEYRING_ROOT),
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'test',
    keyringRoot: KEYRING_ROOT,
    nonce: Uint8Array.from([1, 2, 3, 4]),
    issuedAt: 100,
    expiresAt: 300,
  });
  request.signature = Uint8Array.from([7, 8, 9]);
  const response = createKnowledgeSyncResponseV1({
    request,
    version: 1,
    kind: 'sync-response',
    responder: 'remote',
    summary: createKnowledgeSyncSummaryV1(remote, KEYRING_ROOT),
    relation: 'remote-ahead',
    objectIds: remote.objects.map((object) => object.id).sort(),
    eventIds: remote.events.map((event) => event.id).sort(),
    algorithm: 'test',
    keyringRoot: KEYRING_ROOT,
    issuedAt: 100,
    expiresAt: 300,
  });
  response.signature = Uint8Array.from([4, 5, 6]);
  return { base, remote, request, response };
}

test('fromState and serializeKnowledgeSyncReplayStateV1 read replay state once to close validate-then-use TOCTOU', () => {
  const cache = new KnowledgeSyncReplayCacheV1({ maxEntries: 4 });
  cache.acceptVerifiedRequest({ requestId: DIGEST_A, expiresAt: 200 }, 10);
  const valid = cache.snapshot();

  // Getter flips entries after first read: fromState must use validated snapshot, not re-read.
  let fromStateEntryReads = 0;
  const toctouFromState = {
    version: valid.version,
    maxEntries: valid.maxEntries,
    cacheRoot: valid.cacheRoot,
  };
  Object.defineProperty(toctouFromState, 'entries', {
    enumerable: true,
    get() {
      fromStateEntryReads += 1;
      return fromStateEntryReads === 1
        ? valid.entries
        : [{ requestId: DIGEST_B, expiresAt: 999 }];
    },
  });
  const restored = KnowledgeSyncReplayCacheV1.fromState(toctouFromState);
  assert.equal(fromStateEntryReads, 1);
  assert.equal(restored.has(DIGEST_A, 10), true);
  assert.equal(restored.has(DIGEST_B, 10), false);

  // Getter flips entries and maxEntries after first read during serialization.
  let serializeEntryReads = 0;
  let serializeMaxReads = 0;
  const toctouSerialize = {
    version: valid.version,
    cacheRoot: valid.cacheRoot,
  };
  Object.defineProperty(toctouSerialize, 'entries', {
    enumerable: true,
    get() {
      serializeEntryReads += 1;
      return serializeEntryReads === 1
        ? valid.entries
        : [{ requestId: DIGEST_B, expiresAt: 999 }];
    },
  });
  Object.defineProperty(toctouSerialize, 'maxEntries', {
    enumerable: true,
    get() {
      serializeMaxReads += 1;
      return serializeMaxReads === 1 ? valid.maxEntries : 999;
    },
  });
  const encoded = serializeKnowledgeSyncReplayStateV1(toctouSerialize);
  assert.equal(serializeEntryReads, 1);
  assert.equal(serializeMaxReads, 1);
  assert.deepEqual(deserializeKnowledgeSyncReplayStateV1(encoded), valid);
});

test('verifyKnowledgeSyncExchangeV5 and async/transport helpers snapshot request, nested summary, and options.now once', async () => {
  const { remote, request, response } = makeFixture();

  // Sync verifyKnowledgeSyncExchangeV5 must read request.requestId, request.summary.summaryRoot, and options.now once.
  const syncCache = new KnowledgeSyncReplayCacheV1();
  let syncReqIdReads = 0;
  let syncSummaryRootReads = 0;
  let syncNowReads = 0;
  const syncSummary = { ...request.summary };
  Object.defineProperty(syncSummary, 'summaryRoot', {
    enumerable: true,
    get() {
      syncSummaryRootReads += 1;
      return syncSummaryRootReads === 1
        ? request.summary.summaryRoot
        : DIGEST_B;
    },
  });
  const syncRequest = { ...request, summary: syncSummary };
  Object.defineProperty(syncRequest, 'requestId', {
    enumerable: true,
    get() {
      syncReqIdReads += 1;
      return syncReqIdReads === 1 ? request.requestId : DIGEST_B;
    },
  });
  const syncOptions = {
    replayCache: syncCache,
    expectedKeyringRoot: KEYRING_ROOT,
    resolveKey: () => Uint8Array.from([9]),
    verifySignature: () => true,
  };
  Object.defineProperty(syncOptions, 'now', {
    enumerable: true,
    get() {
      syncNowReads += 1;
      return syncNowReads === 1 ? 150 : 999;
    },
  });

  verifyKnowledgeSyncExchangeV5(syncRequest, response, syncOptions);
  assert.equal(syncReqIdReads, 1);
  assert.equal(syncSummaryRootReads, 1);
  assert.equal(syncNowReads, 1);
  assert.equal(syncCache.has(request.requestId, 150), true);
  assert.equal(syncCache.has(DIGEST_B, 150), false);

  // Async verifyKnowledgeSyncExchangeV5Async reads nested summary and options.now once.
  const asyncCache = new KnowledgeSyncReplayCacheV1();
  let asyncNowReads = 0;
  let asyncSummaryReads = 0;
  const asyncSummary = { ...request.summary };
  Object.defineProperty(asyncSummary, 'summaryRoot', {
    enumerable: true,
    get() {
      asyncSummaryReads += 1;
      return asyncSummaryReads === 1 ? request.summary.summaryRoot : DIGEST_B;
    },
  });
  const asyncOptions = {
    replayCache: asyncCache,
    expectedKeyringRoot: KEYRING_ROOT,
    resolveKey: () => Uint8Array.from([9]),
    verifySignature: async () => true,
  };
  Object.defineProperty(asyncOptions, 'now', {
    enumerable: true,
    get() {
      asyncNowReads += 1;
      return asyncNowReads === 1 ? 150 : 999;
    },
  });
  await verifyKnowledgeSyncExchangeV5Async(
    { ...request, summary: asyncSummary },
    response,
    asyncOptions
  );
  assert.equal(asyncNowReads, 1);
  assert.equal(asyncSummaryReads, 1);
  assert.equal(asyncCache.has(request.requestId, 150), true);

  // Transport helpers read transport.request / transport.requestImage and options.now once, and isolate cross-realm nonce/signature.
  const crossRealmNonce = vm.runInNewContext('new Uint8Array([1, 2, 3, 4])');
  const crossRealmSig = vm.runInNewContext('new Uint8Array([7, 8, 9])');
  const crossRealmReq = {
    ...request,
    nonce: crossRealmNonce,
    signature: crossRealmSig,
  };
  const transportCache = new KnowledgeSyncReplayCacheV1();
  let transportGetterReads = 0;
  let transportNowReads = 0;
  const transport = {};
  Object.defineProperty(transport, 'request', {
    enumerable: true,
    get() {
      transportGetterReads += 1;
      return async () => {
        // Mutating caller's cross-realm arrays during async transport must not affect verified snapshot.
        crossRealmNonce[0] = 255;
        crossRealmSig[0] = 255;
        return encodeKnowledgeSyncResponseV1(response);
      };
    },
  });
  const transportOpts = {
    replayCache: transportCache,
    expectedKeyringRoot: KEYRING_ROOT,
    resolveKey: () => Uint8Array.from([9]),
    verifySignature: async () => true,
    transport,
  };
  Object.defineProperty(transportOpts, 'now', {
    enumerable: true,
    get() {
      transportNowReads += 1;
      return transportNowReads === 1 ? 150 : 999;
    },
  });
  const transportResult = await exchangeKnowledgeSyncOverTransportV5(
    crossRealmReq,
    transportOpts
  );
  assert.equal(transportGetterReads, 1);
  assert.equal(transportNowReads, 1);
  assert.deepEqual([...transportResult.request.nonce], [1, 2, 3, 4]);
  assert.deepEqual([...transportResult.request.signature], [7, 8, 9]);

  // Image transport helper reads transport.requestImage and options.now once.
  const imgCache = new KnowledgeSyncReplayCacheV1();
  let imgGetterReads = 0;
  let imgNowReads = 0;
  const imgTransport = {};
  Object.defineProperty(imgTransport, 'requestImage', {
    enumerable: true,
    get() {
      imgGetterReads += 1;
      return async () => ({
        responseBytes: encodeKnowledgeSyncResponseV1(response),
        imageBytes: remote.bytes,
      });
    },
  });
  const imgOpts = {
    replayCache: imgCache,
    expectedKeyringRoot: KEYRING_ROOT,
    resolveKey: () => Uint8Array.from([9]),
    verifySignature: async () => true,
    transport: imgTransport,
  };
  Object.defineProperty(imgOpts, 'now', {
    enumerable: true,
    get() {
      imgNowReads += 1;
      return imgNowReads === 1 ? 150 : 999;
    },
  });
  await exchangeKnowledgeSyncImageOverTransportV5(request, imgOpts);
  assert.equal(imgGetterReads, 1);
  assert.equal(imgNowReads, 1);
});

test('deserializeKnowledgeSyncReplayStateV1 accepts cross-realm Uint8Array and rejects detached/non-Uint8Array/exotic inputs', () => {
  const cache = new KnowledgeSyncReplayCacheV1({ maxEntries: 2 });
  cache.acceptVerifiedRequest({ requestId: DIGEST_A, expiresAt: 100 }, 10);
  const snap = cache.snapshot();
  const encoded = serializeKnowledgeSyncReplayStateV1(snap);

  const crossRealmBytes = vm.runInNewContext(
    `new Uint8Array([${Array.from(encoded).join(',')}])`
  );
  assert.deepEqual(
    deserializeKnowledgeSyncReplayStateV1(crossRealmBytes),
    snap
  );

  const detachedBuf = new ArrayBuffer(encoded.length);
  const detachedView = new Uint8Array(detachedBuf);
  detachedView.set(encoded);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });

  for (const bad of [detachedView, encoded.buffer, 1024, 'abc', [1, 2], null]) {
    assert.throws(
      () => deserializeKnowledgeSyncReplayStateV1(bad),
      /Malformed V5 sync replay state bytes/
    );
  }

  // Built-in exotic and prototype-stripped objects are rejected as replay state or options.
  const strippedMap = Object.setPrototypeOf(new Map(), null);
  Object.assign(strippedMap, snap);
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.assign(strippedError, snap);
  const crossRealmError = vm.runInNewContext('new Error("x")');
  Object.assign(crossRealmError, snap);
  const argsObj = (function () {
    return arguments;
  })();
  Object.assign(argsObj, snap);
  const taggedObj = Object.assign({ [Symbol.toStringTag]: 'Object' }, snap);

  for (const badRecord of [
    new Date(),
    new Map(),
    new Set(),
    /re/,
    strippedMap,
    strippedError,
    crossRealmError,
    argsObj,
    taggedObj,
  ]) {
    assert.throws(
      () => new KnowledgeSyncReplayCacheV1(badRecord),
      /Malformed V5 sync replay cache options/
    );
    assert.throws(
      () => serializeKnowledgeSyncReplayStateV1(badRecord),
      /Malformed V5 sync replay state/
    );
    assert.throws(
      () => KnowledgeSyncReplayCacheV1.fromState(badRecord),
      /Malformed V5 sync replay state/
    );
  }
});
