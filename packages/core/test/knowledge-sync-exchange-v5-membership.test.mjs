import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KnowledgeSyncReplayCacheV1,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  encodeKnowledgeSyncResponseV1,
  exchangeKnowledgeSyncImageOverTransportV5,
} from '../dist/index.js';

const encoder = new TextEncoder();
const keyringRoot = 'sha256-' + 'a'.repeat(64);

function makeFixture(objectCount = 8, eventCount = 4) {
  const base = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: encoder.encode('base'), meta: {} }],
  });
  const objects = [];
  for (let i = 0; i < objectCount; i++) {
    objects.push({ kind: 'chunk', bytes: encoder.encode(`chunk-${i}`), meta: { i } });
  }
  const events = [];
  for (let i = 0; i < eventCount; i++) {
    events.push({
      version: 1,
      parents: [base.commitDigest],
      actor: 'remote',
      actorCounter: i + 1,
      kind: 'object.update',
      target: base.objects[0].id,
      payload: base.objects[0].id,
      provenance: { i },
    });
  }
  const remote = createKnowledgeImageV5({ baseImage: base, actor: 'remote', objects, events });
  const request = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary: createKnowledgeSyncSummaryV1(base, keyringRoot),
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'test',
    keyringRoot,
    nonce: Uint8Array.from([1, 2, 3]),
    issuedAt: 100,
    expiresAt: 300,
  });
  request.signature = Uint8Array.from([1]);
  return { base, remote, request };
}

function makeSignedResponse(request, remote, objectIds, eventIds) {
  const response = createKnowledgeSyncResponseV1({
    request,
    version: 1,
    kind: 'sync-response',
    responder: 'remote',
    summary: createKnowledgeSyncSummaryV1(remote, keyringRoot),
    relation: 'remote-ahead',
    objectIds,
    eventIds,
    algorithm: 'test',
    keyringRoot,
    issuedAt: 100,
    expiresAt: 300,
  });
  response.signature = Uint8Array.from([2]);
  return response;
}

const makeOptions = (replayCache, response, image) => ({
  replayCache,
  now: 150,
  expectedKeyringRoot: keyringRoot,
  resolveKey: () => Uint8Array.from([9]),
  verifySignature: () => true,
  transport: {
    requestImage: () => ({
      responseBytes: encodeKnowledgeSyncResponseV1(response),
      imageBytes: image.bytes,
    }),
  },
});

test('V5 sync image exchange accepts valid full, subset, and empty objectIds/eventIds', async () => {
  const { remote, request } = makeFixture(12, 6);
  const allObjectIds = remote.objects.map((o) => o.id).sort();
  const allEventIds = remote.events.map((e) => e.id).sort();

  // Full membership
  const fullCache = new KnowledgeSyncReplayCacheV1();
  const fullResp = makeSignedResponse(request, remote, allObjectIds, allEventIds);
  const fullResult = await exchangeKnowledgeSyncImageOverTransportV5(request, makeOptions(fullCache, fullResp, remote));
  assert.equal(fullResult.image.stateRoot, remote.stateRoot);
  assert.equal(fullCache.size, 1);

  // Subset membership
  const subsetCache = new KnowledgeSyncReplayCacheV1();
  const subsetResp = makeSignedResponse(request, remote, allObjectIds.slice(0, 3), allEventIds.slice(0, 2));
  const subsetResult = await exchangeKnowledgeSyncImageOverTransportV5(request, makeOptions(subsetCache, subsetResp, remote));
  assert.equal(subsetResult.image.stateRoot, remote.stateRoot);
  assert.equal(subsetCache.size, 1);

  // Empty lists
  const emptyCache = new KnowledgeSyncReplayCacheV1();
  const emptyResp = makeSignedResponse(request, remote, [], []);
  const emptyResult = await exchangeKnowledgeSyncImageOverTransportV5(request, makeOptions(emptyCache, emptyResp, remote));
  assert.equal(emptyResult.image.stateRoot, remote.stateRoot);
  assert.equal(emptyCache.size, 1);
});

test('V5 sync image exchange rejects response referencing a missing objectId without replay admission', async () => {
  const { remote, request } = makeFixture(12, 6);
  const missingObjectId = 'sha256-' + 'f'.repeat(64);
  const objectIds = [...remote.objects.map((o) => o.id), missingObjectId].sort();
  const eventIds = remote.events.map((e) => e.id).sort();
  const response = makeSignedResponse(request, remote, objectIds, eventIds);
  const replayCache = new KnowledgeSyncReplayCacheV1();

  await assert.rejects(
    () => exchangeKnowledgeSyncImageOverTransportV5(request, makeOptions(replayCache, response, remote)),
    /missing image records/i,
  );
  assert.equal(replayCache.size, 0);
});

test('V5 sync image exchange rejects response referencing a missing eventId without replay admission', async () => {
  const { remote, request } = makeFixture(12, 6);
  const missingEventId = 'sha256-' + 'e'.repeat(64);
  const objectIds = remote.objects.map((o) => o.id).sort();
  const eventIds = [...remote.events.map((e) => e.id), missingEventId].sort();
  const response = makeSignedResponse(request, remote, objectIds, eventIds);
  const replayCache = new KnowledgeSyncReplayCacheV1();

  await assert.rejects(
    () => exchangeKnowledgeSyncImageOverTransportV5(request, makeOptions(replayCache, response, remote)),
    /missing image records/i,
  );
  assert.equal(replayCache.size, 0);
});
