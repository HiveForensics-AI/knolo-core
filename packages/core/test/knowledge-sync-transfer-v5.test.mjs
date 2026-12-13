import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  KnowledgeSyncReplayCacheV1,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  decodeCanonicalCbor,
  deserializeKnowledgeSyncReplayStateV1,
  decodeKnowledgeSyncRequestV1,
  encodeKnowledgeSyncResponseV1,
  exchangeKnowledgeSyncImageOverTransportV5,
  exchangeKnowledgeSyncOverTransportV5,
  serializeKnowledgeSyncReplayStateV1,
  syncSummaryRootV1,
} from '../dist/index.js';
import { DurableKnowledgeSyncReplayStoreV5 } from '../dist/node.js';

function exchangeFixture() {
  const base = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
  const remote = createKnowledgeImageV5({ baseImage: base, actor: 'remote', objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('remote'), meta: {} }] });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const request = createKnowledgeSyncRequestV1({ version: 1, kind: 'sync-request', sender: 'local', summary: createKnowledgeSyncSummaryV1(base, keyringRoot), wantObjectIds: [], wantEventIds: [], algorithm: 'test', keyringRoot, nonce: Uint8Array.from([1, 2, 3]), issuedAt: 100, expiresAt: 300 });
  request.signature = Uint8Array.from([1]);
  const response = createKnowledgeSyncResponseV1({ request, version: 1, kind: 'sync-response', responder: 'remote', summary: createKnowledgeSyncSummaryV1(remote, keyringRoot), relation: 'remote-ahead', objectIds: remote.objects.map((object) => object.id).sort(), eventIds: remote.events.map((event) => event.id).sort(), algorithm: 'test', keyringRoot, issuedAt: 100, expiresAt: 300 });
  response.signature = Uint8Array.from([2]);
  return { base, remote, request, response, keyringRoot };
}

const verifyOptions = (replayCache) => ({ replayCache, now: 150, expectedKeyringRoot: 'sha256-' + 'a'.repeat(64), resolveKey: () => Uint8Array.from([9]), verifySignature: () => true });

test('V5 sync image transfer verifies metadata and image before replay admission', async () => {
  const fixture = exchangeFixture();
  const replayCache = new KnowledgeSyncReplayCacheV1();
  let calls = 0;
  const result = await exchangeKnowledgeSyncImageOverTransportV5(fixture.request, { ...verifyOptions(replayCache), transport: { requestImage: (requestBytes) => { calls++; assert.deepEqual([...decodeKnowledgeSyncRequestV1(requestBytes).nonce], [1, 2, 3]); return { responseBytes: encodeKnowledgeSyncResponseV1(fixture.response), imageBytes: fixture.remote.bytes }; } } });
  assert.equal(result.image.stateRoot, fixture.remote.stateRoot);
  assert.equal(calls, 1);
  assert.equal(replayCache.size, 1);
  await assert.rejects(() => exchangeKnowledgeSyncImageOverTransportV5(fixture.request, { ...verifyOptions(replayCache), transport: { requestImage: () => { calls++; return { responseBytes: encodeKnowledgeSyncResponseV1(fixture.response), imageBytes: fixture.remote.bytes }; } } }), /replay/i);
  assert.equal(calls, 1);

  const failedCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(() => exchangeKnowledgeSyncImageOverTransportV5(fixture.request, { ...verifyOptions(failedCache), transport: { requestImage: () => ({ responseBytes: encodeKnowledgeSyncResponseV1(fixture.response), imageBytes: fixture.base.bytes }) } }), /state root/i);
  assert.equal(failedCache.size, 0);
});

test('V5 replay state is canonical and durably recoverable', () => {
  const cache = new KnowledgeSyncReplayCacheV1({ maxEntries: 2 });
  cache.acceptVerifiedRequest({ requestId: 'sha256-' + '2'.repeat(64), expiresAt: 20 }, 5);
  cache.acceptVerifiedRequest({ requestId: 'sha256-' + '1'.repeat(64), expiresAt: 30 }, 5);
  const restored = deserializeKnowledgeSyncReplayStateV1(serializeKnowledgeSyncReplayStateV1(cache.snapshot()));
  assert.deepEqual(restored, cache.snapshot());

  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-replay-'));
  const path = join(directory, 'replay.v5');
  try {
    const store = DurableKnowledgeSyncReplayStoreV5.open(path, { maxEntries: 2 });
    store.replayCache.acceptVerifiedRequest({ requestId: 'sha256-' + '3'.repeat(64), expiresAt: 40 }, 5);
    store.close();
    const reopened = DurableKnowledgeSyncReplayStoreV5.open(path);
    assert.equal(reopened.replayCache.has('sha256-' + '3'.repeat(64), 10), true);
    reopened.close();
    const corrupted = new Uint8Array(readFileSync(path));
    corrupted[corrupted.length - 1] ^= 1;
    writeFileSync(path, corrupted);
    assert.throws(() => DurableKnowledgeSyncReplayStoreV5.open(path), /CBOR|root|replay|Malformed/i);
    assert.equal(readdirSync(directory).includes('replay.v5.lock'), false);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('V5 sync image transfer rejects forged response summary fields and omitted keyringRoot without replay admission', async () => {
  const base = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
  const remote = createKnowledgeImageV5({ baseImage: base, actor: 'remote', objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('remote'), meta: {} }] });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const pinnedRequest = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary: createKnowledgeSyncSummaryV1(base, keyringRoot),
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'test',
    keyringRoot,
    nonce: Uint8Array.from([4, 5, 6]),
    issuedAt: 100,
    expiresAt: 300,
  });
  pinnedRequest.signature = Uint8Array.from([1]);

  // Forged response summary keeps matching stateRoot but lies about sequence/commitDigest.
  const realSummary = createKnowledgeSyncSummaryV1(remote, keyringRoot);
  const forgedSummaryBody = {
    version: 1,
    stateRoot: realSummary.stateRoot,
    commitDigest: 'sha256-' + 'd'.repeat(64),
    sequence: realSummary.sequence + 99,
    parents: realSummary.parents,
    objectRoot: realSummary.objectRoot,
    eventRoot: realSummary.eventRoot,
    keyringRoot,
  };
  const forgedSummary = { ...forgedSummaryBody, summaryRoot: syncSummaryRootV1(forgedSummaryBody) };
  const forgedResponse = createKnowledgeSyncResponseV1({
    request: pinnedRequest,
    version: 1,
    kind: 'sync-response',
    responder: 'remote',
    summary: forgedSummary,
    relation: 'remote-ahead',
    objectIds: remote.objects.map((object) => object.id).sort(),
    eventIds: remote.events.map((event) => event.id).sort(),
    algorithm: 'test',
    keyringRoot,
    issuedAt: 100,
    expiresAt: 300,
  });
  forgedResponse.signature = Uint8Array.from([2]);

  const forgedCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      exchangeKnowledgeSyncImageOverTransportV5(pinnedRequest, {
        ...verifyOptions(forgedCache),
        transport: {
          requestImage: () => ({
            responseBytes: encodeKnowledgeSyncResponseV1(forgedResponse),
            imageBytes: remote.bytes,
          }),
        },
      }),
    /summary root mismatch/i
  );
  assert.equal(forgedCache.size, 0);

  // Omitted keyringRoot on request must fail closed before calling transport or admitting replay.
  const unpinnedRequest = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary: createKnowledgeSyncSummaryV1(base, keyringRoot),
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'test',
    nonce: Uint8Array.from([7, 8, 9]),
    issuedAt: 100,
    expiresAt: 300,
  });
  unpinnedRequest.signature = Uint8Array.from([1]);
  const unpinnedCache = new KnowledgeSyncReplayCacheV1();
  let transportCalled = false;
  await assert.rejects(
    () =>
      exchangeKnowledgeSyncImageOverTransportV5(unpinnedRequest, {
        ...verifyOptions(unpinnedCache),
        transport: {
          requestImage: () => {
            transportCalled = true;
            throw new Error('transport should not be invoked');
          },
        },
      }),
    /keyring root mismatch/i
  );
  assert.equal(transportCalled, false);
  assert.equal(unpinnedCache.size, 0);
});

test('V5 sync replay state rejects extra CBOR keys, duplicate initialEntries, negative/-0 times, and malformed transport payloads', async () => {
  const idA = 'sha256-' + '1'.repeat(64);
  const idB = 'sha256-' + '2'.repeat(64);
  const cache = new KnowledgeSyncReplayCacheV1({ maxEntries: 4 });
  cache.acceptVerifiedRequest({ requestId: idA, expiresAt: 100 }, 10);
  const validBytes = serializeKnowledgeSyncReplayStateV1(cache.snapshot());

  // Extra top-level CBOR key must fail closed on deserialize.
  const extraTop = decodeCanonicalCbor(validBytes);
  extraTop.unexpected = true;
  assert.throws(() => deserializeKnowledgeSyncReplayStateV1(canonicalCbor(extraTop)), /replay state fields/i);

  // Extra CBOR key inside an entry must fail closed on deserialize.
  const extraEntry = decodeCanonicalCbor(validBytes);
  extraEntry.entries[0].extra = 'tampered';
  assert.throws(() => deserializeKnowledgeSyncReplayStateV1(canonicalCbor(extraEntry)), /replay state fields/i);

  // In-memory replay state with extra keys must also fail closed on fromState / serialize.
  assert.throws(
    () => KnowledgeSyncReplayCacheV1.fromState({ ...cache.snapshot(), unexpected: 1 }),
    /replay state fields/i
  );
  assert.throws(
    () => serializeKnowledgeSyncReplayStateV1({ ...cache.snapshot(), entries: [{ ...cache.snapshot().entries[0], extra: 1 }] }),
    /replay state fields/i
  );

  // Non-Uint8Array bytes input must fail closed.
  for (const badBytes of [null, undefined, 16, 'not-bytes', {}]) {
    assert.throws(() => deserializeKnowledgeSyncReplayStateV1(badBytes), /replay state bytes/i);
  }

  // Constructor must reject duplicate requestIds, non-array/null entries, and -0 expiresAt.
  assert.throws(
    () => new KnowledgeSyncReplayCacheV1({ maxEntries: 4 }, [{ requestId: idA, expiresAt: 20 }, { requestId: idA, expiresAt: 30 }]),
    /Duplicate V5 sync replay state entry/
  );
  assert.throws(() => new KnowledgeSyncReplayCacheV1({ maxEntries: 4 }, [null]), /Malformed V5 sync replay state entries/);
  assert.throws(() => new KnowledgeSyncReplayCacheV1({ maxEntries: 4 }, [{ requestId: idB, expiresAt: -0 }]), /Malformed V5 sync replay state entries/);
  assert.throws(() => new KnowledgeSyncReplayCacheV1({ maxEntries: 4 }, 'not-an-array'), /Malformed V5 sync replay state entries/);

  // Negative and -0 `now` must fail closed in has() and acceptVerifiedRequest().
  for (const badNow of [-1, -0]) {
    assert.throws(() => cache.has(idA, badNow), /non-negative safe integer/i);
    assert.throws(() => cache.acceptVerifiedRequest({ requestId: idB, expiresAt: 50 }, badNow), /non-negative safe integer/i);
  }
  assert.throws(() => cache.acceptVerifiedRequest(null, 10), /Malformed V5 sync request/);

  // Malformed transport return values must fail closed instead of allocating zeroed Uint8Arrays.
  const fixture = exchangeFixture();
  for (const badResponse of [null, undefined, 64, 'not-bytes', {}]) {
    const failedCache = new KnowledgeSyncReplayCacheV1();
    await assert.rejects(
      () =>
        exchangeKnowledgeSyncOverTransportV5(fixture.request, {
          ...verifyOptions(failedCache),
          transport: { request: () => badResponse },
        }),
      /transport bytes/i
    );
    assert.equal(failedCache.size, 0);
  }

  for (const badTransfer of [
    null,
    undefined,
    { responseBytes: 64, imageBytes: fixture.remote.bytes },
    { responseBytes: encodeKnowledgeSyncResponseV1(fixture.response), imageBytes: 'not-bytes' },
  ]) {
    const failedCache = new KnowledgeSyncReplayCacheV1();
    await assert.rejects(
      () =>
        exchangeKnowledgeSyncImageOverTransportV5(fixture.request, {
          ...verifyOptions(failedCache),
          transport: { requestImage: () => badTransfer },
        }),
      /transfer response|transport bytes/i
    );
    assert.equal(failedCache.size, 0);
  }
});
