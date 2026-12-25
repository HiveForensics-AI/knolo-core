import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KnowledgeSyncReplayCacheV1,
  KnowledgeSyncTransferErrorV1,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  encodeKnowledgeSyncResponseV1,
  executeKnowledgeSyncHostDeploymentV5,
} from '../dist/index.js';
import { InMemoryKnowledgeSyncHostAdapterV5 } from '../dist/node.js';

const encoder = new TextEncoder();

function buildSyncFixture() {
  const base = createKnowledgeImageV5({
    actor: 'base',
    objects: [{ kind: 'chunk', bytes: encoder.encode('base'), meta: {} }],
  });
  const remote = createKnowledgeImageV5({
    baseImage: base,
    actor: 'remote',
    objects: [
      { kind: 'chunk', bytes: encoder.encode('remote-update'), meta: {} },
    ],
  });
  const keyringRoot = `sha256-${'b'.repeat(64)}`;
  const request = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local-peer',
    summary: createKnowledgeSyncSummaryV1(base, keyringRoot),
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'test',
    keyringRoot,
    nonce: Uint8Array.from([4, 5, 6]),
    issuedAt: 1000,
    expiresAt: 5000,
  });
  request.signature = Uint8Array.from([1]);
  const response = createKnowledgeSyncResponseV1({
    request,
    version: 1,
    kind: 'sync-response',
    responder: 'remote-peer',
    relation: 'remote-ahead',
    summary: createKnowledgeSyncSummaryV1(remote, keyringRoot),
    objectIds: remote.objects.map((o) => o.id),
    eventIds: remote.events.map((e) => e.id),
    algorithm: 'test',
    keyringRoot,
    issuedAt: 1001,
    expiresAt: 5000,
  });
  response.signature = Uint8Array.from([2]);
  const responseBytes = encodeKnowledgeSyncResponseV1(response);
  return {
    remote,
    request,
    responseBytes,
    keyringRoot,
  };
}

test('resumed sync transfer resets stale checkpoint to offset 0 after corrupted resume failure', async () => {
  const fixture = buildSyncFixture();
  const savedCheckpoints = [];
  const checkpoints = new Map();
  const checkpointStore = {
    load: ({ requestId, peerId }) => checkpoints.get(`${peerId}:${requestId}`),
    save: ({ requestId, peerId }, cp) => {
      checkpoints.set(`${peerId}:${requestId}`, { ...cp });
      savedCheckpoints.push({ ...cp });
    },
  };

  const seenOffsets = [];
  const events = [];
  let attempt = 0;

  const adapter = new InMemoryKnowledgeSyncHostAdapterV5([
    {
      peerId: 'remote-peer',
      handler: (_reqBytes, checkpoint) => {
        attempt++;
        const offset = checkpoint?.offset ?? 0;
        seenOffsets.push(offset);
        if (attempt === 1) {
          throw new KnowledgeSyncTransferErrorV1('connection reset', {
            requestId: fixture.request.requestId,
            offset: 256,
            totalBytes: fixture.remote.bytes.length,
          });
        }
        if (attempt === 2) {
          const corrupted = fixture.remote.bytes.slice();
          corrupted[corrupted.length - 1] ^= 0xff;
          return {
            responseBytes: fixture.responseBytes,
            imageBytes: corrupted,
          };
        }
        assert.equal(offset, 0);
        return {
          responseBytes: fixture.responseBytes,
          imageBytes: fixture.remote.bytes,
        };
      },
    },
  ]);

  const result = await executeKnowledgeSyncHostDeploymentV5({
    request: fixture.request,
    discovery: adapter,
    transport: adapter,
    verification: {
      expectedKeyringRoot: fixture.keyringRoot,
      resolveKey: () => Uint8Array.from([9]),
      verifySignature: async () => true,
      replayCache: new KnowledgeSyncReplayCacheV1(),
    },
    now: 2000,
    maxAttempts: 3,
    checkpointStore,
    monitor: (event) => {
      events.push(event);
    },
  });

  assert.equal(result.attempts, 3);
  assert.equal(result.image.stateRoot, fixture.remote.stateRoot);
  assert.deepEqual(seenOffsets, [0, 256, 0]);
  assert.deepEqual(
    savedCheckpoints.map((c) => c.offset),
    [256, 0, fixture.remote.bytes.length]
  );
  const retryEvents = events.filter((e) => e.kind === 'transfer.retry');
  assert.deepEqual(
    retryEvents.map((e) => e.resumeOffset),
    [256, 0]
  );
});

test('failed resumed transfer clears persisted checkpoint so a subsequent deployment call is not stuck', async () => {
  const fixture = buildSyncFixture();
  const checkpoints = new Map();
  const key = `remote-peer:${fixture.request.requestId}`;
  checkpoints.set(key, {
    requestId: fixture.request.requestId,
    offset: 128,
    totalBytes: fixture.remote.bytes.length,
  });
  const checkpointStore = {
    load: ({ requestId, peerId }) => checkpoints.get(`${peerId}:${requestId}`),
    save: ({ requestId, peerId }, cp) => {
      checkpoints.set(`${peerId}:${requestId}`, { ...cp });
    },
  };

  let calls = 0;
  const adapter = new InMemoryKnowledgeSyncHostAdapterV5([
    {
      peerId: 'remote-peer',
      handler: (_reqBytes, checkpoint) => {
        calls++;
        if (calls === 1) {
          assert.equal(checkpoint?.offset, 128);
          throw new Error('peer rejected stale resume offset');
        }
        assert.equal(checkpoint?.offset, 0);
        return {
          responseBytes: fixture.responseBytes,
          imageBytes: fixture.remote.bytes,
        };
      },
    },
  ]);

  const replayCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      executeKnowledgeSyncHostDeploymentV5({
        request: fixture.request,
        discovery: adapter,
        transport: adapter,
        verification: {
          expectedKeyringRoot: fixture.keyringRoot,
          resolveKey: () => Uint8Array.from([9]),
          verifySignature: async () => true,
          replayCache,
        },
        now: 2000,
        maxAttempts: 1,
        checkpointStore,
      }),
    /peer rejected stale resume offset/
  );
  assert.equal(checkpoints.get(key)?.offset, 0);

  const result = await executeKnowledgeSyncHostDeploymentV5({
    request: fixture.request,
    discovery: adapter,
    transport: adapter,
    verification: {
      expectedKeyringRoot: fixture.keyringRoot,
      resolveKey: () => Uint8Array.from([9]),
      verifySignature: async () => true,
      replayCache,
    },
    now: 2001,
    maxAttempts: 1,
    checkpointStore,
  });
  assert.equal(result.image.stateRoot, fixture.remote.stateRoot);
});
