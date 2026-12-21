import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  syncRequestPayloadV1,
  syncSummaryRootV1,
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncRequestV5Async,
  verifyKnowledgeSyncResponseV5,
} from '../dist/index.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('sync-proto-exotic'),
        meta: {},
      },
    ],
  });
  const keyringRoot = `sha256-${'a'.repeat(64)}`;
  const summary = createKnowledgeSyncSummaryV1(image, keyringRoot);
  const request = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'k1',
    keyringRoot,
    nonce: Uint8Array.from([1, 2, 3, 4]),
    issuedAt: 10,
    expiresAt: 300,
  });
  request.signature = Uint8Array.from([9, 8, 7, 6]);
  const response = createKnowledgeSyncResponseV1({
    request,
    version: 1,
    kind: 'sync-response',
    responder: 'remote',
    summary,
    relation: 'equal',
    objectIds: [],
    eventIds: [],
    algorithm: 'Ed25519',
    keyId: 'k2',
    keyringRoot,
    issuedAt: 10,
    expiresAt: 300,
  });
  response.signature = Uint8Array.from([5, 4, 3, 2]);
  const options = {
    now: 20,
    expectedKeyringRoot: keyringRoot,
    resolveKey: () => Uint8Array.from([11, 22]),
    verifySignature: () => true,
  };
  return { keyringRoot, summary, request, response, options };
}

function makeForgedExotics(base) {
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  Object.assign(strippedWeakRef, base);
  const crossStrippedWeakRef = vm.runInNewContext(
    'Object.setPrototypeOf(new WeakRef({}), null)'
  );
  Object.assign(crossStrippedWeakRef, base);
  const strippedRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  Object.assign(strippedRegistry, base);
  const crossStrippedRegistry = vm.runInNewContext(
    'Object.setPrototypeOf(new FinalizationRegistry(() => {}), null)'
  );
  Object.assign(crossStrippedRegistry, base);
  return [
    Object.assign(Object.create(Error.prototype), base),
    Object.assign(Object.create(TypeError.prototype), base),
    Object.assign(Object.create(Array.prototype), base),
    Object.assign(Object.create(Date.prototype), base),
    Object.assign(Object.create(RegExp.prototype), base),
    strippedWeakRef,
    crossStrippedWeakRef,
    strippedRegistry,
    crossStrippedRegistry,
  ];
}

test('V5 sync protocol rejects prototype-chain Error/Array/Date/RegExp fakes and prototype-stripped WeakRef/FinalizationRegistry', async () => {
  const { request, response, summary, options } = makeFixture();

  for (const badRequest of makeForgedExotics(request)) {
    assert.throws(
      () => syncRequestPayloadV1(badRequest),
      /Malformed V5 sync request/i
    );
    assert.throws(
      () => verifyKnowledgeSyncRequestV5(badRequest, options),
      /Malformed V5 sync request/i
    );
    await assert.rejects(
      () => verifyKnowledgeSyncRequestV5Async(badRequest, options),
      /Malformed V5 sync request/i
    );
  }

  for (const badResponse of makeForgedExotics(response)) {
    assert.throws(
      () => verifyKnowledgeSyncResponseV5(request, badResponse, options),
      /Malformed V5 sync response/i
    );
  }

  for (const badSummary of makeForgedExotics(summary)) {
    assert.throws(
      () => syncRequestPayloadV1({ ...request, summary: badSummary }),
      /Malformed V5 sync summary/i
    );
  }

  for (const badOpts of makeForgedExotics(options)) {
    assert.throws(
      () => verifyKnowledgeSyncRequestV5(request, badOpts),
      /options must be an object/i
    );
  }

  // Plain and null-prototype records remain accepted.
  verifyKnowledgeSyncRequestV5(
    Object.assign(Object.create(null), request),
    Object.assign(Object.create(null), options)
  );
});

test('V5 sync protocol rejects Error.prototype fakes and stripped errors under Node 20/22 without Error.isError', async () => {
  const { request, options } = makeFixture();
  const originalIsError = Error.isError;
  let mod;
  try {
    delete Error.isError;
    mod = await import('../dist/knowledge_sync_protocol_v5.js?node20-sim=1');
  } finally {
    if (originalIsError !== undefined) {
      Object.defineProperty(Error, 'isError', {
        value: originalIsError,
        writable: true,
        enumerable: false,
        configurable: true,
      });
    }
  }

  const fakes = [
    Object.assign(Object.create(Error.prototype), request),
    Object.assign(
      Object.setPrototypeOf(new Error('boom'), Object.prototype),
      request
    ),
    Object.assign(vm.runInNewContext('new Error("cross")'), request),
  ];
  for (const fake of fakes) {
    assert.throws(
      () => mod.verifyKnowledgeSyncRequestV5(fake, options),
      /Malformed V5 sync request/i
    );
  }
});

test('snapshotIds and snapshotSummary read array length once and guard against mid-iteration mutation and invalid lengths', () => {
  const { summary } = makeFixture();
  const d1 = `sha256-${'1'.repeat(64)}`;
  const d2 = `sha256-${'2'.repeat(64)}`;

  // Getter truncating wantObjectIds mid-iteration must fail closed.
  const truncatingIds = [d1, d2];
  let truncReads = 0;
  Object.defineProperty(truncatingIds, 0, {
    enumerable: true,
    get() {
      truncReads += 1;
      truncatingIds.length = 1;
      return d1;
    },
  });
  assert.throws(
    () =>
      createKnowledgeSyncRequestV1({
        version: 1,
        kind: 'sync-request',
        sender: 'local',
        summary,
        wantObjectIds: truncatingIds,
        wantEventIds: [],
        algorithm: 'Ed25519',
        nonce: Uint8Array.from([1, 2, 3, 4]),
        issuedAt: 10,
        expiresAt: 300,
      }),
    /Invalid V5 sync digest list/i
  );
  assert.equal(truncReads, 1);

  // Getter pushing onto wantObjectIds mid-iteration must not append beyond initial length snapshot.
  const growingIds = [d1];
  let growReads = 0;
  Object.defineProperty(growingIds, 0, {
    enumerable: true,
    get() {
      growReads += 1;
      growingIds.push(d2);
      return d1;
    },
  });
  const grownRequest = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary,
    wantObjectIds: growingIds,
    wantEventIds: [],
    algorithm: 'Ed25519',
    nonce: Uint8Array.from([1, 2, 3, 4]),
    issuedAt: 10,
    expiresAt: 300,
  });
  assert.equal(growReads, 1);
  assert.deepEqual(grownRequest.wantObjectIds, [d1]);

  // Proxy returning changing length must only have length read once.
  let lenReads = 0;
  const proxyIds = new Proxy([d1, d2], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 2 : 0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  const proxiedRequest = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'local',
    summary,
    wantObjectIds: proxyIds,
    wantEventIds: [],
    algorithm: 'Ed25519',
    nonce: Uint8Array.from([1, 2, 3, 4]),
    issuedAt: 10,
    expiresAt: 300,
  });
  assert.equal(lenReads, 1);
  assert.deepEqual(proxiedRequest.wantObjectIds, [d1, d2]);

  // Invalid proxy lengths (-0, -1, 1.5, NaN, Infinity) must fail closed.
  for (const badLen of [-0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    const badProxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () =>
        createKnowledgeSyncRequestV1({
          version: 1,
          kind: 'sync-request',
          sender: 'local',
          summary,
          wantObjectIds: badProxy,
          wantEventIds: [],
          algorithm: 'Ed25519',
          nonce: Uint8Array.from([1, 2, 3, 4]),
          issuedAt: 10,
          expiresAt: 300,
        }),
      /Invalid V5 sync digest list/i
    );
  }

  // Getter truncating summary.parents mid-iteration must fail closed even if summaryRoot matches truncated array.
  const truncatingParents = [d1, d2];
  let parentReads = 0;
  Object.defineProperty(truncatingParents, 0, {
    enumerable: true,
    get() {
      parentReads += 1;
      truncatingParents.length = 1;
      return d1;
    },
  });
  const summaryBody = {
    version: 1,
    sequence: summary.sequence,
    parents: [d1],
    stateRoot: summary.stateRoot,
    commitDigest: summary.commitDigest,
    objectRoot: summary.objectRoot,
    eventRoot: summary.eventRoot,
    keyringRoot: summary.keyringRoot,
  };
  const forgedSummary = {
    ...summaryBody,
    parents: truncatingParents,
    summaryRoot: syncSummaryRootV1(summaryBody),
  };
  assert.throws(
    () =>
      createKnowledgeSyncRequestV1({
        version: 1,
        kind: 'sync-request',
        sender: 'local',
        summary: forgedSummary,
        wantObjectIds: [],
        wantEventIds: [],
        algorithm: 'Ed25519',
        nonce: Uint8Array.from([1, 2, 3, 4]),
        issuedAt: 10,
        expiresAt: 300,
      }),
    /Malformed V5 sync summary/i
  );
  assert.equal(parentReads, 1);

  // Invalid summary.parents proxy length (-0, NaN) must fail closed.
  for (const badLen of [-0, Number.NaN]) {
    const badParents = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () =>
        createKnowledgeSyncRequestV1({
          version: 1,
          kind: 'sync-request',
          sender: 'local',
          summary: { ...summary, parents: badParents },
          wantObjectIds: [],
          wantEventIds: [],
          algorithm: 'Ed25519',
          nonce: Uint8Array.from([1, 2, 3, 4]),
          issuedAt: 10,
          expiresAt: 300,
        }),
      /Malformed V5 sync summary/i
    );
  }
});
