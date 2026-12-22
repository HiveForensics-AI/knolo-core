import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KnowledgeSyncReplayCacheV1,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  executeKnowledgeSyncHostDeploymentV5,
} from '../dist/index.js';
import { InMemoryKnowledgeSyncHostAdapterV5 } from '../dist/node.js';

function fixture() {
  const base = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('host base'),
        meta: {},
      },
    ],
  });
  const remote = createKnowledgeImageV5({
    baseImage: base,
    actor: 'remote',
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('host remote'),
        meta: {},
      },
    ],
  });
  const keyringRoot = `sha256-${'a'.repeat(64)}`;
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
  const response = createKnowledgeSyncResponseV1({
    request,
    version: 1,
    kind: 'sync-response',
    responder: 'remote',
    summary: createKnowledgeSyncSummaryV1(remote, keyringRoot),
    relation: 'remote-ahead',
    objectIds: remote.objects.map((object) => object.id).sort(),
    eventIds: remote.events.map((event) => event.id).sort(),
    algorithm: 'test',
    keyringRoot,
    issuedAt: 100,
    expiresAt: 300,
  });
  response.signature = Uint8Array.from([2]);
  return { base, remote, request, response, keyringRoot };
}

function verification(replayCache) {
  return {
    replayCache,
    expectedKeyringRoot: `sha256-${'a'.repeat(64)}`,
    resolveKey: () => Uint8Array.from([9]),
    verifySignature: () => true,
  };
}

function deploy(value, offset, handler) {
  const adapter = new InMemoryKnowledgeSyncHostAdapterV5([
    { peerId: 'remote', handler },
  ]);
  return executeKnowledgeSyncHostDeploymentV5({
    request: value.request,
    discovery: adapter,
    transport: adapter,
    verification: verification(new KnowledgeSyncReplayCacheV1()),
    now: 150,
    peerId: 'remote',
    maxAttempts: 1,
    checkpointStore: {
      load: () => ({ requestId: value.request.requestId, offset }),
      save: () => {},
    },
  });
}

test('V5 host deployment rejects a stored transfer checkpoint whose offset is negative zero', async () => {
  const value = fixture();
  let calls = 0;
  await assert.rejects(
    () =>
      deploy(value, -0, () => {
        calls += 1;
        throw new Error('transport must not be reached');
      }),
    /^Error: Malformed V5 host transfer checkpoint\.$/
  );
  assert.equal(calls, 0);
});

test('V5 host deployment still accepts a stored transfer checkpoint whose offset is a real zero', async () => {
  const value = fixture();
  let calls = 0;
  await assert.rejects(
    () =>
      deploy(value, 0, () => {
        calls += 1;
        throw new Error('stop after the checkpoint was accepted');
      }),
    (error) => !String(error).includes('Malformed V5 host transfer checkpoint')
  );
  assert.equal(calls, 1);
});
