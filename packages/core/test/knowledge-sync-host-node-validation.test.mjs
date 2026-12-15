import assert from 'node:assert/strict';
import test from 'node:test';
import {
  InMemoryKnowledgeSyncHostAdapterV5,
  executeKnowledgeSyncHostFastForwardV5,
} from '../dist/node.js';

test('InMemoryKnowledgeSyncHostAdapterV5 validates peer registrations, request arguments, and isolates checkpoints', async () => {
  assert.throws(() => new InMemoryKnowledgeSyncHostAdapterV5('not-an-array'), /must be an array/i);
  const sparse = new Array(1);
  assert.throws(() => new InMemoryKnowledgeSyncHostAdapterV5(sparse), /holes/i);

  const adapter = new InMemoryKnowledgeSyncHostAdapterV5();
  for (const badId of ['', '   ', 123, null, {}]) {
    assert.throws(() => adapter.addPeer(badId, () => ({ responseBytes: new Uint8Array(), imageBytes: new Uint8Array() })), /peer ID is invalid/i);
  }
  for (const badHandler of [null, undefined, 'fn', {}]) {
    assert.throws(() => adapter.addPeer('peer-a', badHandler), /handler must be a function/i);
  }

  let seenCheckpoint;
  adapter.addPeer('peer-a', (_req, cp) => {
    seenCheckpoint = cp;
    if (cp) cp.offset = 9999;
    return { responseBytes: new Uint8Array([1]), imageBytes: new Uint8Array([2]) };
  });

  await assert.rejects(() => adapter.requestImage(null, new Uint8Array([1])), /valid peerId/i);
  await assert.rejects(() => adapter.requestImage({ peerId: 'peer-a' }, 'bad-bytes'), /Uint8Array/i);

  const originalCheckpoint = { requestId: 'sha256-' + 'a'.repeat(64), offset: 12 };
  await adapter.requestImage({ peerId: 'peer-a' }, new Uint8Array([1, 2]), originalCheckpoint);
  assert.equal(seenCheckpoint.offset, 9999);
  assert.equal(originalCheckpoint.offset, 12);
});

test('executeKnowledgeSyncHostFastForwardV5 rejects malformed options before invoking deployment', async () => {
  let discoveryCalled = false;
  const deployment = {
    discovery: {
      discover() {
        discoveryCalled = true;
        return [];
      },
    },
  };

  for (const badOpts of [
    null,
    undefined,
    [],
    { deployment, store: null, actor: 'host', authorization: {} },
    { deployment, store: {}, actor: '   ', authorization: {} },
    { deployment, store: {}, actor: 'host', authorization: null },
  ]) {
    await assert.rejects(
      () => executeKnowledgeSyncHostFastForwardV5(badOpts),
      /Malformed V5 sync host fast-forward options/i,
    );
  }
  assert.equal(discoveryCalled, false);
});
