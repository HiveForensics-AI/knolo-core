import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  KnowledgeSyncReplayCacheV1,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  encodeKnowledgeSyncResponseV1,
} from '../dist/index.js';
import {
  DurableKnowledgeImageStoreV5,
  InMemoryKnowledgeSyncHostAdapterV5,
  executeKnowledgeSyncHostFastForwardV5,
} from '../dist/node.js';

function makeExchangeFixture({ relation = 'remote-ahead' } = {}) {
  const base = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('base-state'),
        meta: {},
      },
    ],
  });
  const remote =
    relation === 'equal'
      ? base
      : relation === 'diverged'
        ? createKnowledgeImageV5({
            actor: 'diverged-peer',
            objects: [
              {
                kind: 'chunk',
                bytes: new TextEncoder().encode('unrelated-branch'),
                meta: {},
              },
            ],
          })
        : createKnowledgeImageV5({
            baseImage: base,
            actor: 'remote',
            objects: [
              {
                kind: 'chunk',
                bytes: new TextEncoder().encode('remote-ahead-state'),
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
    relation,
    objectIds: remote.objects.map((object) => object.id).sort(),
    eventIds: remote.events.map((object) => object.id).sort(),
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

function withStore(initial, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-ff-integrity-'));
  const filePath = join(dir, 'store.v5');
  const store = DurableKnowledgeImageStoreV5.open(filePath, initial);
  return Promise.resolve()
    .then(() => fn(store))
    .finally(() => {
      try {
        store.close();
      } catch {
        // already closed
      }
      rmSync(dir, { recursive: true, force: true });
    });
}

test('executeKnowledgeSyncHostFastForwardV5 validates actor, authorization, and store before invoking transport or burning replay cache', async () => {
  const fx = makeExchangeFixture();
  await withStore(fx.base, async (store) => {
    const replayCache = new KnowledgeSyncReplayCacheV1();
    let transportCalls = 0;
    const adapter = new InMemoryKnowledgeSyncHostAdapterV5([
      {
        peerId: 'remote',
        handler: () => {
          transportCalls += 1;
          return {
            responseBytes: encodeKnowledgeSyncResponseV1(fx.response),
            imageBytes: fx.remote.bytes,
          };
        },
      },
    ]);
    const deployment = {
      request: fx.request,
      discovery: adapter,
      transport: adapter,
      verification: verification(replayCache),
      now: 150,
      peerId: 'remote',
    };

    await assert.rejects(
      () =>
        executeKnowledgeSyncHostFastForwardV5({
          deployment,
          store,
          actor: '   ',
          authorization: { authorize: () => true, audit: () => {} },
        }),
      /actor is required/i
    );
    assert.equal(transportCalls, 0);
    assert.equal(replayCache.size, 0);

    await assert.rejects(
      () =>
        executeKnowledgeSyncHostFastForwardV5({
          deployment,
          store,
          actor: 'sync-host',
          authorization: { authorize: () => true },
        }),
      /boundary is required/i
    );
    assert.equal(transportCalls, 0);
    assert.equal(replayCache.size, 0);

    await assert.rejects(
      () =>
        executeKnowledgeSyncHostFastForwardV5({
          deployment,
          store: null,
          actor: 'sync-host',
          authorization: { authorize: () => true, audit: () => {} },
        }),
      /store is required/i
    );
    assert.equal(transportCalls, 0);
    assert.equal(replayCache.size, 0);
  });
});

test('executeKnowledgeSyncHostFastForwardV5 rejects non-remote-ahead plans before calling authorize or recording an allowed audit event', async () => {
  for (const relation of ['equal', 'diverged']) {
    const fx = makeExchangeFixture({ relation });
    await withStore(fx.base, async (store) => {
      let authorizeCalls = 0;
      const auditEvents = [];
      const adapter = new InMemoryKnowledgeSyncHostAdapterV5([
        {
          peerId: 'remote',
          handler: () => ({
            responseBytes: encodeKnowledgeSyncResponseV1(fx.response),
            imageBytes: fx.remote.bytes,
          }),
        },
      ]);

      await assert.rejects(
        () =>
          executeKnowledgeSyncHostFastForwardV5({
            deployment: {
              request: fx.request,
              discovery: adapter,
              transport: adapter,
              verification: verification(new KnowledgeSyncReplayCacheV1()),
              now: 150,
              peerId: 'remote',
            },
            store,
            actor: 'sync-host',
            authorization: {
              authorize: () => {
                authorizeCalls += 1;
                return true;
              },
              audit: (event) => auditEvents.push(event),
            },
          }),
        new RegExp(`direct remote-ahead state, received ${relation}`)
      );

      assert.equal(
        authorizeCalls,
        0,
        `authorize must not run for relation=${relation}`
      );
      assert.equal(
        auditEvents.length,
        0,
        `audit must not record allowed sync for relation=${relation}`
      );
    });
  }
});

test('executeKnowledgeSyncHostFastForwardV5 audits verified deployment requestId even if deploymentOptions.request mutates during await', async () => {
  const fx = makeExchangeFixture();
  const originalRequestId = fx.request.requestId;
  await withStore(fx.base, async (store) => {
    const auditEvents = [];
    const deploymentOptions = {
      request: fx.request,
      discovery: null,
      transport: null,
      verification: verification(new KnowledgeSyncReplayCacheV1()),
      now: 150,
      peerId: 'remote',
    };
    const adapter = new InMemoryKnowledgeSyncHostAdapterV5([
      {
        peerId: 'remote',
        handler: async () => {
          deploymentOptions.request = {
            ...fx.request,
            requestId: `sha256-${'f'.repeat(64)}`,
          };
          return {
            responseBytes: encodeKnowledgeSyncResponseV1(fx.response),
            imageBytes: fx.remote.bytes,
          };
        },
      },
    ]);
    deploymentOptions.discovery = adapter;
    deploymentOptions.transport = adapter;

    const result = await executeKnowledgeSyncHostFastForwardV5({
      deployment: deploymentOptions,
      store,
      actor: 'sync-host',
      authorization: {
        authorize: () => true,
        audit: (event) => auditEvents.push(event),
      },
    });

    assert.equal(result.afterStateRoot, fx.remote.stateRoot);
    assert.equal(auditEvents.length, 1);
    assert.equal(auditEvents[0].details.requestId, originalRequestId);
  });
});

test('executeKnowledgeSyncHostFastForwardV5 aborts if store stateRoot changes during authorize/audit', async () => {
  const fx = makeExchangeFixture();
  await withStore(fx.base, async (store) => {
    const adapter = new InMemoryKnowledgeSyncHostAdapterV5([
      {
        peerId: 'remote',
        handler: () => ({
          responseBytes: encodeKnowledgeSyncResponseV1(fx.response),
          imageBytes: fx.remote.bytes,
        }),
      },
    ]);

    await assert.rejects(
      () =>
        executeKnowledgeSyncHostFastForwardV5({
          deployment: {
            request: fx.request,
            discovery: adapter,
            transport: adapter,
            verification: verification(new KnowledgeSyncReplayCacheV1()),
            now: 150,
            peerId: 'remote',
          },
          store,
          actor: 'sync-host',
          authorization: {
            authorize: () => {
              const tx = store.beginTransaction({ actor: 'concurrent-writer' });
              tx.addObject({
                kind: 'chunk',
                bytes: new TextEncoder().encode('concurrent-commit'),
                meta: {},
              });
              tx.commit();
              return true;
            },
            audit: () => {},
          },
        }),
      /state root changed after sync authorization/i
    );
  });
});

test('executeKnowledgeSyncHostFastForwardV5 fails closed on revoked Proxy store, authorization, and options', async () => {
  const fx = makeExchangeFixture();
  const { proxy: revokedProxy, revoke } = Proxy.revocable({}, {});
  revoke();

  const adapter = new InMemoryKnowledgeSyncHostAdapterV5([
    {
      peerId: 'remote',
      handler: () => ({
        responseBytes: encodeKnowledgeSyncResponseV1(fx.response),
        imageBytes: fx.remote.bytes,
      }),
    },
  ]);
  const deployment = {
    request: fx.request,
    discovery: adapter,
    transport: adapter,
    verification: verification(new KnowledgeSyncReplayCacheV1()),
    now: 150,
    peerId: 'remote',
  };

  await assert.rejects(
    () => executeKnowledgeSyncHostFastForwardV5(revokedProxy),
    /V5 sync host fast-forward options must be an object\./
  );

  await assert.rejects(
    () =>
      executeKnowledgeSyncHostFastForwardV5({
        deployment,
        store: revokedProxy,
        actor: 'sync-host',
        authorization: { authorize: () => true, audit: () => {} },
      }),
    /V5 sync host fast-forward store is required\./
  );

  await withStore(fx.base, async (store) => {
    await assert.rejects(
      () =>
        executeKnowledgeSyncHostFastForwardV5({
          deployment,
          store,
          actor: 'sync-host',
          authorization: revokedProxy,
        }),
      /V5 authorized operation boundary is required\./
    );

    const throwingAuth = {
      get authorize() {
        throw new TypeError('authorize-getter-boom');
      },
      audit: () => {},
    };
    await assert.rejects(
      () =>
        executeKnowledgeSyncHostFastForwardV5({
          deployment,
          store,
          actor: 'sync-host',
          authorization: throwingAuth,
        }),
      /V5 authorized operation boundary is required\./
    );
  });
});
