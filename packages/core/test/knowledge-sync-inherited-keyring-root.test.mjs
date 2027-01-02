import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncRequestV5Async,
  verifyKnowledgeSyncResponseV5,
  verifyKnowledgeSyncResponseV5Async,
} from '../dist/index.js';

const pinnedRoot = `sha256-${'a'.repeat(64)}`;

// The pinned root comes from a getter, the other options are own fields.
class PinnedOptions {
  now = 1;
  resolveKey = () => new Uint8Array(32).fill(1);
  verifySignature = () => true;
  get expectedKeyringRoot() {
    return pinnedRoot;
  }
}

function messages(keyringRoot) {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('sync'), meta: {} },
    ],
  });
  const shared = {
    version: 1,
    algorithm: 'Ed25519',
    keyId: 'key-1',
    issuedAt: 0,
    expiresAt: 300,
    ...(keyringRoot ? { keyringRoot } : {}),
  };
  const summary = createKnowledgeSyncSummaryV1(image, keyringRoot);
  const signature = new Uint8Array(64).fill(1);
  const request = {
    ...createKnowledgeSyncRequestV1({
      ...shared,
      kind: 'sync-request',
      sender: 'local',
      summary,
      wantObjectIds: [],
      wantEventIds: [],
      nonce: Uint8Array.from([1, 2, 3, 4]),
    }),
    signature,
  };
  const response = {
    ...createKnowledgeSyncResponseV1({
      ...shared,
      request,
      kind: 'sync-response',
      responder: 'peer',
      summary,
      relation: 'equal',
      objectIds: [],
      eventIds: [],
    }),
    signature,
  };
  return { request, response };
}

test('an inherited keyring root refuses messages without a root', async () => {
  const { request, response } = messages();
  const options = new PinnedOptions();
  const mismatch = /keyring root mismatch/;
  assert.throws(() => verifyKnowledgeSyncRequestV5(request, options), mismatch);
  assert.throws(
    () => verifyKnowledgeSyncResponseV5(request, response, options),
    mismatch
  );
  await assert.rejects(
    verifyKnowledgeSyncRequestV5Async(request, options),
    mismatch
  );
  await assert.rejects(
    verifyKnowledgeSyncResponseV5Async(request, response, options),
    mismatch
  );
});

test('an inherited keyring root accepts messages with that root', async () => {
  const { request, response } = messages(pinnedRoot);
  const options = new PinnedOptions();
  verifyKnowledgeSyncRequestV5(request, options);
  verifyKnowledgeSyncResponseV5(request, response, options);
  await verifyKnowledgeSyncRequestV5Async(request, options);
  await verifyKnowledgeSyncResponseV5Async(request, response, options);
});
