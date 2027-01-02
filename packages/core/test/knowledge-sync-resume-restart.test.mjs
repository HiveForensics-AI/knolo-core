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

const text = (value) => new TextEncoder().encode(value);
const child = (base, words) =>
  createKnowledgeImageV5({
    baseImage: base,
    actor: 'remote',
    objects: [{ kind: 'chunk', bytes: text(words), meta: {} }],
  });

const base = createKnowledgeImageV5({
  objects: [{ kind: 'metadata', bytes: text('base'), meta: {} }],
});
const first = child(base, 'the first release '.repeat(40));
const second = child(base, 'a corrected release '.repeat(50));
const request = createKnowledgeSyncRequestV1({
  version: 1,
  kind: 'sync-request',
  sender: 'local',
  summary: createKnowledgeSyncSummaryV1(base),
  wantObjectIds: [],
  wantEventIds: [],
  algorithm: 'test',
  nonce: Uint8Array.from([1, 2, 3]),
  issuedAt: 100,
  expiresAt: 300,
});
request.signature = Uint8Array.from([1]);

function answer(image) {
  const response = createKnowledgeSyncResponseV1({
    request,
    version: 1,
    kind: 'sync-response',
    responder: 'remote',
    summary: createKnowledgeSyncSummaryV1(image),
    relation: 'remote-ahead',
    objectIds: image.objects.map((object) => object.id).sort(),
    eventIds: image.events.map((event) => event.id).sort(),
    algorithm: 'test',
    issuedAt: 100,
    expiresAt: 300,
  });
  response.signature = Uint8Array.from([2]);
  return encodeKnowledgeSyncResponseV1(response);
}

/**
 * A host that keeps the bytes it received, asks for the rest from the
 * checkpoint, and loses the connection once for each entry of `cuts`.
 */
function host({ cuts, serve }) {
  const disk = new Uint8Array(1 << 20);
  const checkpoints = [];
  const offsets = [];
  const events = [];
  let saved;
  return {
    checkpoints,
    offsets,
    events,
    sync: (maxAttempts) =>
      executeKnowledgeSyncHostDeploymentV5({
        request,
        now: 150,
        maxAttempts,
        discovery: { discover: () => [{ peerId: 'remote' }] },
        checkpointStore: {
          load: () => saved,
          save: (_key, checkpoint) => {
            saved = checkpoint;
            checkpoints.push(checkpoint.offset);
          },
        },
        monitor: (event) => events.push(event.kind),
        transport: {
          requestImage: (_peer, _request, checkpoint) => {
            const offset = checkpoint?.offset ?? 0;
            offsets.push(offset);
            const image = serve(offsets.length);
            const cut = cuts.shift();
            disk.set(image.bytes.subarray(offset, cut?.at), offset);
            if (cut?.error) throw cut.error;
            if (cut) {
              throw new KnowledgeSyncTransferErrorV1('Connection lost.', {
                requestId: request.requestId,
                offset: cut.at,
                totalBytes: image.bytes.length,
              });
            }
            return {
              responseBytes: answer(image),
              imageBytes: disk.slice(0, image.bytes.length),
            };
          },
        },
        verification: {
          replayCache: new KnowledgeSyncReplayCacheV1(),
          resolveKey: () => Uint8Array.from([9]),
          verifySignature: () => true,
        },
      }),
  };
}

test('a resumed transfer starts over when the peer has a new image since the checkpoint', async () => {
  const peer = host({
    cuts: [{ at: 700 }],
    serve: (call) => (call === 1 ? first : second),
  });
  const result = await peer.sync(3);
  assert.equal(result.image.stateRoot, second.stateRoot);
  assert.equal(result.attempts, 3);
  assert.deepEqual(peer.offsets, [0, 700, 0]);
  assert.deepEqual(peer.checkpoints, [700, 0, second.bytes.length]);
});

test('a restarted host does not resume again behind bytes that were refused', async () => {
  const peer = host({
    cuts: [{ at: 700 }],
    serve: (call) => (call === 1 ? first : second),
  });
  await assert.rejects(() => peer.sync(1), /Connection lost/);
  await assert.rejects(() => peer.sync(1));
  assert.equal((await peer.sync(1)).image.stateRoot, second.stateRoot);
  assert.deepEqual(peer.offsets, [0, 700, 0]);
});

test('a lost connection keeps the checkpoint, and an unchanged image is resumed', async () => {
  const peer = host({
    cuts: [{ at: 700 }, { at: 700, error: new Error('socket hang up') }],
    serve: () => first,
  });
  const result = await peer.sync(3);
  assert.equal(result.image.stateRoot, first.stateRoot);
  assert.deepEqual(peer.offsets, [0, 700, 700]);
  assert.deepEqual(peer.checkpoints, [700, first.bytes.length]);
});
