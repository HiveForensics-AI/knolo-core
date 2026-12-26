import assert from 'node:assert/strict';
import test from 'node:test';
import { executeKnowledgeSyncHostDeploymentV5 } from '../dist/knowledge_sync_host_v5.js';

const baseRequest = {
  requestId: 'sha256-' + 'a'.repeat(64),
  sender: 'agent:sender',
  summary: { summaryRoot: 'sha256-' + 'b'.repeat(64) },
};

test('executeKnowledgeSyncHostDeploymentV5 rejects sparse peers and inherited/non-string peerId', async () => {
  const sparsePeers = [{ peerId: 'peer-a' }, ,];
  await assert.rejects(
    () =>
      executeKnowledgeSyncHostDeploymentV5({
        request: baseRequest,
        discovery: { discover: () => sparsePeers },
        transport: { requestImage: () => { throw new Error('unreachable'); } },
        verification: {},
        now: 1,
      }),
    /malformed peers/
  );

  const inheritedPeer = Object.create({ peerId: 'peer-proto' });
  await assert.rejects(
    () =>
      executeKnowledgeSyncHostDeploymentV5({
        request: baseRequest,
        discovery: { discover: () => [inheritedPeer] },
        transport: { requestImage: () => { throw new Error('unreachable'); } },
        verification: {},
        now: 1,
      }),
    /malformed peers/
  );

  await assert.rejects(
    () =>
      executeKnowledgeSyncHostDeploymentV5({
        request: baseRequest,
        discovery: { discover: () => [{ peerId: 123 }] },
        transport: { requestImage: () => { throw new Error('unreachable'); } },
        verification: {},
        now: 1,
      }),
    /malformed peers/
  );
});

test('executeKnowledgeSyncHostDeploymentV5 rejects -0 totalBytes in loaded checkpoint', async () => {
  await assert.rejects(
    () =>
      executeKnowledgeSyncHostDeploymentV5({
        request: baseRequest,
        discovery: { discover: () => [{ peerId: 'peer-a' }] },
        checkpointStore: {
          load: () => ({
            requestId: baseRequest.requestId,
            offset: 0,
            totalBytes: -0,
          }),
          save: () => {},
        },
        transport: { requestImage: () => { throw new Error('unreachable'); } },
        verification: {},
        now: 1,
      }),
    /Malformed V5 host transfer checkpoint/
  );
});
