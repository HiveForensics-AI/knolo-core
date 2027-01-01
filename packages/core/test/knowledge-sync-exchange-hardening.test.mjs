import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncSummaryV1,
  exchangeKnowledgeSyncImageOverTransportV5,
  exchangeKnowledgeSyncOverTransportV5,
  KnowledgeSyncReplayCacheV1,
  serializeKnowledgeSyncReplayStateV1,
  signKnowledgeSyncRequestWithEd25519,
} from '../dist/index.js';

const DIGEST_A = `sha256-${'a'.repeat(64)}`;

test('KnowledgeSyncReplayCacheV1 validates options, own entry fields, -0 expiresAt, and inherited replay state', () => {
  assert.throws(
    () => new KnowledgeSyncReplayCacheV1(null),
    /Malformed V5 sync replay cache options/
  );
  assert.throws(
    () => new KnowledgeSyncReplayCacheV1({ onChange: 'not-a-fn' }),
    /onChange must be a function/
  );
  assert.throws(
    () =>
      new KnowledgeSyncReplayCacheV1(
        {},
        [Object.create({ requestId: DIGEST_A, expiresAt: 100 })]
      ),
    /Malformed V5 sync replay state entries/
  );

  const cache = new KnowledgeSyncReplayCacheV1();
  assert.throws(
    () => cache.acceptVerifiedRequest(null, 0),
    /Malformed V5 sync request/
  );
  assert.throws(
    () =>
      cache.acceptVerifiedRequest(
        Object.create({ requestId: DIGEST_A, expiresAt: 100 }),
        0
      ),
    /Invalid digest/
  );
  assert.throws(
    () => cache.acceptVerifiedRequest({ requestId: DIGEST_A, expiresAt: -0 }, 0),
    /validity window/
  );

  cache.acceptVerifiedRequest({ requestId: DIGEST_A, expiresAt: 100 }, 10);
  const validState = cache.snapshot();
  assert.throws(
    () => serializeKnowledgeSyncReplayStateV1(Object.create(validState)),
    /Malformed V5 sync replay state/
  );
  assert.throws(
    () =>
      KnowledgeSyncReplayCacheV1.fromState({
        ...validState,
        entries: [Object.create(validState.entries[0])],
      }),
    /Malformed V5 sync replay state entries/
  );
});

test('sync transport exchange helpers reject non-binary/numeric/detached transport outputs without allocating', async () => {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const pub = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', pair.publicKey)
  );
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode('sync-exchange'), meta: {} },
    ],
  });
  const summary = createKnowledgeSyncSummaryV1(image);
  const request = await signKnowledgeSyncRequestWithEd25519(
    createKnowledgeSyncRequestV1({
      version: 1,
      kind: 'sync-request',
      sender: 'peer-a',
      summary,
      wantObjectIds: [],
      wantEventIds: [],
      algorithm: 'Ed25519',
      keyId: 'k1',
      nonce: Uint8Array.from([1, 2, 3, 4]),
      issuedAt: 10,
      expiresAt: 200,
    }),
    pair.privateKey,
    webcrypto
  );

  const baseOptions = {
    now: 20,
    replayCache: new KnowledgeSyncReplayCacheV1(),
    resolveKey: () => pub,
    verifySignature: async (_alg, key, message, sig) => {
      const k = await webcrypto.subtle.importKey(
        'raw',
        key,
        { name: 'Ed25519' },
        false,
        ['verify']
      );
      return webcrypto.subtle.verify({ name: 'Ed25519' }, k, sig, message);
    },
  };

  const ab = new Uint8Array([1, 2, 3]).buffer;
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });

  // Numeric (OOM vector), plain array, Int16Array, null, and detached buffer must all fail cleanly.
  for (const badBytes of [50_000_000, [1, 2, 3], new Int16Array([1]), null, detached]) {
    await assert.rejects(
      () =>
        exchangeKnowledgeSyncOverTransportV5(request, {
          ...baseOptions,
          transport: { request: async () => badBytes },
        }),
      /Malformed V5 sync transport bytes/
    );
  }

  await assert.rejects(
    () =>
      exchangeKnowledgeSyncImageOverTransportV5(request, {
        ...baseOptions,
        transport: { requestImage: async () => null },
      }),
    /Malformed V5 sync transfer payload/
  );
});
