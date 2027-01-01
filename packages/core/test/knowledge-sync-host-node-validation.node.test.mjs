import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  DurableKnowledgeImageStoreV5,
  InMemoryKnowledgeSyncHostAdapterV5,
  executeKnowledgeSyncHostFastForwardV5,
} from '../dist/node.js';

test('InMemoryKnowledgeSyncHostAdapterV5 validates peerId, handler, peer object, and Uint8Array requestBytes', async () => {
  const adapter = new InMemoryKnowledgeSyncHostAdapterV5();
  assert.throws(() => adapter.addPeer('   ', () => ({})), /peer ID/i);
  assert.throws(() => adapter.addPeer(123, () => ({})), /peer ID/i);
  assert.throws(() => adapter.addPeer('peer-a', null), /handler/i);
  assert.throws(() => adapter.addPeer('peer-a', {}), /handler/i);

  let received;
  adapter.addPeer('peer-a', (bytes) => {
    received = bytes;
    return { responseBytes: new Uint8Array(), imageBytes: new Uint8Array() };
  });

  await assert.rejects(
    () => adapter.requestImage(null, new Uint8Array([1])),
    (err) => err instanceof Error && !(err instanceof TypeError)
  );
  await assert.rejects(
    () => adapter.requestImage({ peerId: 'peer-a' }, 'not-bytes'),
    /requestBytes|Uint8Array/i
  );
  await assert.rejects(
    () => adapter.requestImage({ peerId: 'peer-a' }, [1, 2, 3]),
    /requestBytes|Uint8Array/i
  );
  assert.equal(received, undefined);
});

test('executeKnowledgeSyncHostFastForwardV5 fails closed before invoking deployment when store is closed or keyring roots mismatch', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-sync-ff-'));
  try {
    const base = createKnowledgeImageV5({
      objects: [
        { kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} },
      ],
    });
    const store = DurableKnowledgeImageStoreV5.open(path.join(dir, 'store.knolo'), base);

    let transportCalled = false;
    const fakeDeployment = {
      discovery: {
        discover: () => {
          transportCalled = true;
          return [];
        },
      },
      transport: {
        requestImage: async () => {
          transportCalled = true;
          throw new Error('should not run');
        },
      },
    };

    // Mismatched keyring roots must fail fast before contacting transport/replayCache.
    await assert.rejects(
      () =>
        executeKnowledgeSyncHostFastForwardV5({
          deployment: fakeDeployment,
          store,
          actor: 'sync-actor',
          authorization: { authorize: () => true },
          localKeyringRoot: 'sha256-' + 'a'.repeat(64),
          remoteKeyringRoot: 'sha256-' + 'b'.repeat(64),
        }),
      /keyring roots/i
    );
    assert.equal(transportCalled, false);

    // Closed store must fail fast before contacting transport/replayCache.
    store.close();
    await assert.rejects(
      () =>
        executeKnowledgeSyncHostFastForwardV5({
          deployment: fakeDeployment,
          store,
          actor: 'sync-actor',
          authorization: { authorize: () => true },
        }),
      /closed/i
    );
    assert.equal(transportCalled, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
