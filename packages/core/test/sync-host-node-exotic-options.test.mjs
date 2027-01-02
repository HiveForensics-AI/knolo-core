import assert from 'node:assert/strict';
import test from 'node:test';
import {
  executeKnowledgeSyncHostFastForwardV5,
  InMemoryKnowledgeSyncHostAdapterV5,
} from '../dist/node.js';

test('sync host node rejects reparented exotic built-ins for peer and fast-forward options', async () => {
  const adapter = new InMemoryKnowledgeSyncHostAdapterV5([
    { peerId: 'peer-1', handler: () => ({ bytes: new Uint8Array() }) },
  ]);
  const exoticPeer = Object.setPrototypeOf(new Date(), Object.prototype);
  exoticPeer.peerId = 'peer-1';
  await assert.rejects(
    () => adapter.requestImage(exoticPeer, new Uint8Array([1])),
    /peer is invalid/
  );

  const exoticOpts = Object.setPrototypeOf(new Map(), Object.prototype);
  await assert.rejects(
    () => executeKnowledgeSyncHostFastForwardV5(exoticOpts),
    /options must be an object/
  );
});
