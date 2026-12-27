import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KnowledgeSyncReplayCacheV1,
  appendKnowledgeQueryHistoryV5,
  completeKnowledgeRunV1,
  createKnowledgeImageV5,
  createKnowledgeQueryHistoryV5,
  createKnowledgeQueryIndexV5,
  createKnowledgeRunV1,
  inspectKnowledgeRuntimeV5,
  queryKnowledgeImageV5,
  startKnowledgeRunV1,
  verifyKnowledgeRuntimeDiagnosticsV5,
} from '../dist/index.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'source',
        bytes: new TextEncoder().encode('diagnostics hardening'),
        meta: { owner: 'ops' },
      },
    ],
  });
  const query = queryKnowledgeImageV5(
    image,
    'FROM source SEARCH "diagnostics" LIMIT 1'
  );
  const queryHistory = appendKnowledgeQueryHistoryV5(
    createKnowledgeQueryHistoryV5(),
    query,
    10
  );
  const queryIndex = createKnowledgeQueryIndexV5(image);
  const run = createKnowledgeRunV1({
    agentId: 'agent',
    imageStateRoot: image.stateRoot,
    input: { task: 'diagnostics' },
    createdAt: 1,
  });
  const replayCache = new KnowledgeSyncReplayCacheV1({ maxEntries: 16 });
  replayCache.acceptVerifiedRequest(
    { requestId: 'sha256-' + '1'.repeat(64), expiresAt: 100 },
    5
  );
  const replayState = replayCache.snapshot();
  return { image, queryHistory, queryIndex, run, replayState };
}

test('inspectKnowledgeRuntimeV5 snapshots top-level optional artifact getters once so TOCTOU cannot forge summaries', () => {
  const fixture = makeFixture();
  const forgedRun = completeKnowledgeRunV1(
    startKnowledgeRunV1(fixture.run, 2),
    { ok: true },
    3
  );
  const forgedReplayCache = new KnowledgeSyncReplayCacheV1({ maxEntries: 999 });
  const forgedReplay = forgedReplayCache.snapshot();

  let indexReads = 0;
  let historyReads = 0;
  let runReads = 0;
  let replayReads = 0;

  const shiftyInput = {
    image: fixture.image,
    get queryIndex() {
      indexReads += 1;
      return indexReads <= 2
        ? fixture.queryIndex
        : {
            ...fixture.queryIndex,
            indexRoot: 'sha256-' + 'f'.repeat(64),
            objectIds: [],
          };
    },
    get queryHistory() {
      historyReads += 1;
      return historyReads <= 2
        ? fixture.queryHistory
        : {
            ...fixture.queryHistory,
            historyRoot: 'sha256-' + 'e'.repeat(64),
            entries: [],
          };
    },
    get run() {
      runReads += 1;
      return runReads <= 3 ? fixture.run : forgedRun;
    },
    get replayState() {
      replayReads += 1;
      return replayReads <= 2 ? fixture.replayState : forgedReplay;
    },
  };

  const result = inspectKnowledgeRuntimeV5(shiftyInput);
  assert.equal(indexReads, 1);
  assert.equal(historyReads, 1);
  assert.equal(runReads, 1);
  assert.equal(replayReads, 1);
  assert.equal(result.queryIndex.indexRoot, fixture.queryIndex.indexRoot);
  assert.equal(result.queryIndex.objectCount, 1);
  assert.equal(
    result.queryHistory.historyRoot,
    fixture.queryHistory.historyRoot
  );
  assert.equal(result.queryHistory.entryCount, 1);
  assert.equal(result.run.status, 'pending');
  assert.equal(result.run.sequence, 0);
  assert.equal(result.replay.maxEntries, 16);
  assert.equal(result.replay.entryCount, 1);
  verifyKnowledgeRuntimeDiagnosticsV5(fixture, result);
});

test('inspectKnowledgeRuntimeV5 snapshots nested artifact fields once so getters cannot mutate after verification', () => {
  const fixture = makeFixture();
  let runStatusReads = 0;
  const shiftyRun = {
    ...fixture.run,
    get status() {
      runStatusReads += 1;
      return runStatusReads <= 3 ? fixture.run.status : 'completed';
    },
  };

  let replayMaxReads = 0;
  const shiftyReplay = {
    ...fixture.replayState,
    get maxEntries() {
      replayMaxReads += 1;
      return replayMaxReads <= 4 ? fixture.replayState.maxEntries : 9999;
    },
  };

  const result = inspectKnowledgeRuntimeV5({
    image: fixture.image,
    run: shiftyRun,
    replayState: shiftyReplay,
  });
  assert.equal(runStatusReads, 1);
  assert.equal(replayMaxReads, 1);
  assert.equal(result.run.status, 'pending');
  assert.equal(result.replay.maxEntries, 16);
});

test('inspectKnowledgeRuntimeV5 snapshots image object properties once and fails closed on detached or invalid binary inputs', () => {
  const fixture = makeFixture();
  let bytesReads = 0;
  let commitReads = 0;
  let objectsReads = 0;
  let eventsReads = 0;
  let segmentsReads = 0;

  const shiftyImage = {
    stateRoot: fixture.image.stateRoot,
    commitDigest: fixture.image.commitDigest,
    get bytes() {
      bytesReads += 1;
      return bytesReads === 1 ? fixture.image.bytes : new Uint8Array(0);
    },
    get commit() {
      commitReads += 1;
      return commitReads === 1 ? fixture.image.commit : { sequence: 999 };
    },
    get objects() {
      objectsReads += 1;
      return objectsReads === 1 ? fixture.image.objects : [];
    },
    get events() {
      eventsReads += 1;
      return eventsReads === 1 ? fixture.image.events : [];
    },
    get segments() {
      segmentsReads += 1;
      return segmentsReads === 1 ? fixture.image.segments : [];
    },
  };

  const diagnostics = inspectKnowledgeRuntimeV5({ image: shiftyImage });
  assert.equal(bytesReads, 1);
  assert.equal(commitReads, 1);
  assert.equal(objectsReads, 1);
  assert.equal(eventsReads, 1);
  assert.equal(segmentsReads, 1);
  assert.equal(diagnostics.image.stateRoot, fixture.image.stateRoot);

  const detached = new ArrayBuffer(16);
  structuredClone(detached, { transfer: [detached] });
  assert.throws(
    () => inspectKnowledgeRuntimeV5({ image: detached }),
    /Malformed V5 runtime diagnostics image/i
  );
  assert.throws(
    () =>
      inspectKnowledgeRuntimeV5({ image: new DataView(new ArrayBuffer(8)) }),
    /Malformed V5 runtime diagnostics image/i
  );
});

test('verifyKnowledgeRuntimeDiagnosticsV5 snapshots diagnostics and nested fields once', () => {
  const fixture = makeFixture();
  const valid = inspectKnowledgeRuntimeV5(fixture);

  let rootReads = 0;
  let imageReads = 0;
  let seqReads = 0;
  const shiftyDiagnostics = {
    ...valid,
    get diagnosticsRoot() {
      rootReads += 1;
      return rootReads === 1
        ? valid.diagnosticsRoot
        : 'sha256-' + '0'.repeat(64);
    },
    get image() {
      imageReads += 1;
      return imageReads === 1
        ? {
            ...valid.image,
            get sequence() {
              seqReads += 1;
              return seqReads === 1 ? valid.image.sequence : 999;
            },
          }
        : { ...valid.image, sequence: 999 };
    },
  };
  verifyKnowledgeRuntimeDiagnosticsV5(fixture, shiftyDiagnostics);
  assert.equal(rootReads, 1);
  assert.equal(imageReads, 1);
  assert.equal(seqReads, 1);
});

test('verifyKnowledgeRuntimeDiagnosticsV5 rejects CBOR-equivalent BigInt, -0, custom prototype, non-enumerable, and Symbol forgeries', () => {
  const fixture = makeFixture();
  const valid = inspectKnowledgeRuntimeV5(fixture);

  assert.throws(
    () =>
      verifyKnowledgeRuntimeDiagnosticsV5(fixture, {
        ...valid,
        image: { ...valid.image, sequence: BigInt(valid.image.sequence) },
      }),
    /Malformed V5 runtime diagnostics/i
  );
  assert.throws(
    () =>
      verifyKnowledgeRuntimeDiagnosticsV5(fixture, {
        ...valid,
        run: { ...valid.run, sequence: -0 },
      }),
    /Malformed V5 runtime diagnostics/i
  );
  assert.throws(
    () =>
      verifyKnowledgeRuntimeDiagnosticsV5(fixture, {
        ...valid,
        replay: { ...valid.replay, maxEntries: 16n },
      }),
    /Malformed V5 runtime diagnostics/i
  );

  const customProtoImage = Object.assign(
    Object.create({ forged: true }),
    valid.image
  );
  assert.throws(
    () =>
      verifyKnowledgeRuntimeDiagnosticsV5(fixture, {
        ...valid,
        image: customProtoImage,
      }),
    /Malformed V5 runtime diagnostics/i
  );

  const hiddenPropDiagnostics = { ...valid };
  Object.defineProperty(hiddenPropDiagnostics, 'hidden', {
    value: 'tamper',
    enumerable: false,
  });
  assert.throws(
    () => verifyKnowledgeRuntimeDiagnosticsV5(fixture, hiddenPropDiagnostics),
    /Malformed V5 runtime diagnostics/i
  );

  const symbolPropDiagnostics = { ...valid, [Symbol('extra')]: true };
  assert.throws(
    () => verifyKnowledgeRuntimeDiagnosticsV5(fixture, symbolPropDiagnostics),
    /Malformed V5 runtime diagnostics/i
  );
});
