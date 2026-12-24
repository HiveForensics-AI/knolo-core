import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import {
  KnowledgeSyncReplayCacheV1,
  canonicalCbor,
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  deserializeKnowledgeSyncReplayStateV1,
  decodeKnowledgeSyncRequestV1,
  encodeKnowledgeSyncResponseV1,
  exchangeKnowledgeSyncImageOverTransportV5,
  exchangeKnowledgeSyncOverTransportV5,
  serializeKnowledgeSyncReplayStateV1,
  syncSummaryRootV1,
} from '../dist/index.js';
import { DurableKnowledgeSyncReplayStoreV5 } from '../dist/node.js';

function exchangeFixture() {
  const base = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
  const remote = createKnowledgeImageV5({ baseImage: base, actor: 'remote', objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('remote'), meta: {} }] });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const request = createKnowledgeSyncRequestV1({ version: 1, kind: 'sync-request', sender: 'local', summary: createKnowledgeSyncSummaryV1(base, keyringRoot), wantObjectIds: [], wantEventIds: [], algorithm: 'test', keyringRoot, nonce: Uint8Array.from([1, 2, 3]), issuedAt: 100, expiresAt: 300 });
  request.signature = Uint8Array.from([1]);
  const response = createKnowledgeSyncResponseV1({ request, version: 1, kind: 'sync-response', responder: 'remote', summary: createKnowledgeSyncSummaryV1(remote, keyringRoot), relation: 'remote-ahead', objectIds: remote.objects.map((object) => object.id).sort(), eventIds: remote.events.map((event) => event.id).sort(), algorithm: 'test', keyringRoot, issuedAt: 100, expiresAt: 300 });
  response.signature = Uint8Array.from([2]);
  return { base, remote, request, response, keyringRoot };
}

const verifyOptions = (replayCache) => ({ replayCache, now: 150, expectedKeyringRoot: 'sha256-' + 'a'.repeat(64), resolveKey: () => Uint8Array.from([9]), verifySignature: () => true });

test('V5 sync image transfer verifies metadata and image before replay admission', async () => {
  const fixture = exchangeFixture();
  const replayCache = new KnowledgeSyncReplayCacheV1();
  let calls = 0;
  const result = await exchangeKnowledgeSyncImageOverTransportV5(fixture.request, { ...verifyOptions(replayCache), transport: { requestImage: (requestBytes) => { calls++; assert.deepEqual([...decodeKnowledgeSyncRequestV1(requestBytes).nonce], [1, 2, 3]); return { responseBytes: encodeKnowledgeSyncResponseV1(fixture.response), imageBytes: fixture.remote.bytes }; } } });
  assert.equal(result.image.stateRoot, fixture.remote.stateRoot);
  assert.equal(calls, 1);
  assert.equal(replayCache.size, 1);
  await assert.rejects(() => exchangeKnowledgeSyncImageOverTransportV5(fixture.request, { ...verifyOptions(replayCache), transport: { requestImage: () => { calls++; return { responseBytes: encodeKnowledgeSyncResponseV1(fixture.response), imageBytes: fixture.remote.bytes }; } } }), /replay/i);
  assert.equal(calls, 1);

  const failedCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(() => exchangeKnowledgeSyncImageOverTransportV5(fixture.request, { ...verifyOptions(failedCache), transport: { requestImage: () => ({ responseBytes: encodeKnowledgeSyncResponseV1(fixture.response), imageBytes: fixture.base.bytes }) } }), /state root/i);
  assert.equal(failedCache.size, 0);
});

test('V5 sync exchanges accept a transport whose methods are on its class', async () => {
  const { remote, request, response } = exchangeFixture();
  class BaseTransport {
    #calls = 0;
    get calls() {
      return this.#calls;
    }
    send() {
      this.#calls += 1;
      return encodeKnowledgeSyncResponseV1(response);
    }
    async request() {
      return this.send();
    }
  }
  class HttpTransport extends BaseTransport {
    async requestImage() {
      return { responseBytes: this.send(), imageBytes: remote.bytes };
    }
  }
  const options = (transport) => ({
    ...verifyOptions(new KnowledgeSyncReplayCacheV1()),
    transport,
  });

  const transport = new HttpTransport();
  const exchanged = await exchangeKnowledgeSyncOverTransportV5(
    request,
    options(transport)
  );
  assert.equal(exchanged.response.relation, 'remote-ahead');
  const transferred = await exchangeKnowledgeSyncImageOverTransportV5(
    request,
    options(transport)
  );
  assert.equal(transferred.image.stateRoot, remote.stateRoot);
  assert.equal(transport.calls, 2);

  // A transport without the method is still rejected before anything is sent.
  await assert.rejects(
    () =>
      exchangeKnowledgeSyncImageOverTransportV5(
        request,
        options(new BaseTransport())
      ),
    /Malformed V5 sync image transport/
  );
  const foreign = runInNewContext('Object.prototype.request = () => {}; ({})');
  let reads = 0;
  const unreadable = new Proxy(new HttpTransport(), {
    getPrototypeOf(target) {
      if (reads++ > 0) throw new Error('trap');
      return Object.getPrototypeOf(target);
    },
  });
  for (const malformed of [{}, foreign, unreadable]) {
    await assert.rejects(
      () => exchangeKnowledgeSyncOverTransportV5(request, options(malformed)),
      /Malformed V5 sync transport/
    );
  }
});

test('V5 sync exchanges do not take a transport method from a polluted Object.prototype', () => {
  // In a process of its own, so that this one keeps its Object.prototype.
  const script = `
    import { KnowledgeSyncReplayCacheV1, exchangeKnowledgeSyncOverTransportV5 }
      from ${JSON.stringify(new URL('../dist/index.js', import.meta.url).href)};
    const options = {
      now: 1,
      resolveKey: () => undefined,
      verifySignature: () => false,
      replayCache: new KnowledgeSyncReplayCacheV1(),
      transport: {},
    };
    let called = 0;
    Object.defineProperty(Object.prototype, 'request', {
      configurable: true,
      get: () => () => { called += 1; },
    });
    const error = await exchangeKnowledgeSyncOverTransportV5({}, options).catch((error) => error);
    process.stdout.write(called + ' ' + error.message);
  `;
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(output, '0 Malformed V5 sync transport.');
});

test('V5 replay state is canonical and durably recoverable', () => {
  const cache = new KnowledgeSyncReplayCacheV1({ maxEntries: 2 });
  cache.acceptVerifiedRequest({ requestId: 'sha256-' + '2'.repeat(64), expiresAt: 20 }, 5);
  cache.acceptVerifiedRequest({ requestId: 'sha256-' + '1'.repeat(64), expiresAt: 30 }, 5);
  const restored = deserializeKnowledgeSyncReplayStateV1(serializeKnowledgeSyncReplayStateV1(cache.snapshot()));
  assert.deepEqual(restored, cache.snapshot());

  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-replay-'));
  const path = join(directory, 'replay.v5');
  try {
    const store = DurableKnowledgeSyncReplayStoreV5.open(path, { maxEntries: 2 });
    store.replayCache.acceptVerifiedRequest({ requestId: 'sha256-' + '3'.repeat(64), expiresAt: 40 }, 5);
    store.close();
    const reopened = DurableKnowledgeSyncReplayStoreV5.open(path);
    assert.equal(reopened.replayCache.has('sha256-' + '3'.repeat(64), 10), true);
    reopened.close();
    const corrupted = new Uint8Array(readFileSync(path));
    corrupted[corrupted.length - 1] ^= 1;
    writeFileSync(path, corrupted);
    assert.throws(() => DurableKnowledgeSyncReplayStoreV5.open(path), /CBOR|root|replay|Malformed/i);
    assert.equal(readdirSync(directory).includes('replay.v5.lock'), false);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('V5 sync image transfer rejects forged response summary fields and omitted keyringRoot without replay admission', async () => {
  const base = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('base'), meta: {} }] });
  const remote = createKnowledgeImageV5({ baseImage: base, actor: 'remote', objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('remote'), meta: {} }] });
  const keyringRoot = 'sha256-' + 'a'.repeat(64);
  const pinnedRequest = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary: createKnowledgeSyncSummaryV1(base, keyringRoot),
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'test',
    keyringRoot,
    nonce: Uint8Array.from([4, 5, 6]),
    issuedAt: 100,
    expiresAt: 300,
  });
  pinnedRequest.signature = Uint8Array.from([1]);

  // Forged response summary keeps matching stateRoot but lies about sequence/commitDigest.
  const realSummary = createKnowledgeSyncSummaryV1(remote, keyringRoot);
  const forgedSummaryBody = {
    version: 1,
    stateRoot: realSummary.stateRoot,
    commitDigest: 'sha256-' + 'd'.repeat(64),
    sequence: realSummary.sequence + 99,
    parents: realSummary.parents,
    objectRoot: realSummary.objectRoot,
    eventRoot: realSummary.eventRoot,
    keyringRoot,
  };
  const forgedSummary = { ...forgedSummaryBody, summaryRoot: syncSummaryRootV1(forgedSummaryBody) };
  const forgedResponse = createKnowledgeSyncResponseV1({
    request: pinnedRequest,
    version: 1,
    kind: 'sync-response',
    responder: 'remote',
    summary: forgedSummary,
    relation: 'remote-ahead',
    objectIds: remote.objects.map((object) => object.id).sort(),
    eventIds: remote.events.map((event) => event.id).sort(),
    algorithm: 'test',
    keyringRoot,
    issuedAt: 100,
    expiresAt: 300,
  });
  forgedResponse.signature = Uint8Array.from([2]);

  const forgedCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      exchangeKnowledgeSyncImageOverTransportV5(pinnedRequest, {
        ...verifyOptions(forgedCache),
        transport: {
          requestImage: () => ({
            responseBytes: encodeKnowledgeSyncResponseV1(forgedResponse),
            imageBytes: remote.bytes,
          }),
        },
      }),
    /summary root mismatch/i
  );
  assert.equal(forgedCache.size, 0);

  // Omitted keyringRoot on request must fail closed before calling transport or admitting replay.
  const unpinnedRequest = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary: createKnowledgeSyncSummaryV1(base, keyringRoot),
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'test',
    nonce: Uint8Array.from([7, 8, 9]),
    issuedAt: 100,
    expiresAt: 300,
  });
  unpinnedRequest.signature = Uint8Array.from([1]);
  const unpinnedCache = new KnowledgeSyncReplayCacheV1();
  let transportCalled = false;
  await assert.rejects(
    () =>
      exchangeKnowledgeSyncImageOverTransportV5(unpinnedRequest, {
        ...verifyOptions(unpinnedCache),
        transport: {
          requestImage: () => {
            transportCalled = true;
            throw new Error('transport should not be invoked');
          },
        },
      }),
    /keyring root mismatch/i
  );
  assert.equal(transportCalled, false);
  assert.equal(unpinnedCache.size, 0);
});

test('V5 sync replay cache rejects negative times, -0, duplicate or null initial entries, and non-canonical CBOR', () => {
  const id = 'sha256-' + '4'.repeat(64);
  const cache = new KnowledgeSyncReplayCacheV1({ maxEntries: 2 });

  // Negative and -0 clocks are rejected; 0 remains valid.
  assert.throws(() => cache.has(id, -1), /non-negative safe integer/i);
  assert.throws(() => cache.has(id, -0), /non-negative safe integer/i);
  assert.throws(() => cache.acceptVerifiedRequest({ requestId: id, expiresAt: 10 }, -1), /non-negative safe integer/i);
  assert.equal(cache.has(id, 0), false);
  cache.acceptVerifiedRequest({ requestId: id, expiresAt: 10 }, 0);
  assert.equal(cache.has(id, 0), true);

  // Duplicate, null, and -0 initial entries are rejected.
  assert.throws(
    () => new KnowledgeSyncReplayCacheV1({ maxEntries: 4 }, [{ requestId: id, expiresAt: 10 }, { requestId: id, expiresAt: 20 }]),
    /malformed V5 sync replay state entries/i
  );
  assert.throws(
    () => new KnowledgeSyncReplayCacheV1({ maxEntries: 4 }, [null]),
    /malformed V5 sync replay state entries/i
  );
  assert.throws(
    () => new KnowledgeSyncReplayCacheV1({ maxEntries: 4 }, [{ requestId: id, expiresAt: -0 }]),
    /malformed V5 sync replay state entries/i
  );

  // Non-canonical CBOR with extra unknown fields is rejected on deserialize.
  const snap = cache.snapshot();
  const extraFieldBytes = canonicalCbor({ ...snap, unexpected: true });
  assert.throws(
    () => deserializeKnowledgeSyncReplayStateV1(extraFieldBytes),
    /non-canonical/i
  );
  assert.deepEqual(
    deserializeKnowledgeSyncReplayStateV1(serializeKnowledgeSyncReplayStateV1(snap)),
    snap
  );
});
