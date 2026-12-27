import assert from 'node:assert/strict';
import test from 'node:test';
import { InMemoryKnowledgeSyncHostAdapterV5 } from '../dist/node.js';

test('addPeer rejects a peer id that cannot be stringified', () => {
  const adapter = new InMemoryKnowledgeSyncHostAdapterV5();
  assert.throws(() => adapter.addPeer(Object.create(null), () => {}), {
    name: 'Error',
    message:
      'V5 in-memory sync peer ID is invalid or already registered: [unprintable].',
  });
});
