import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canonicalCbor,
  checkpointKnowledgeRunV1,
  completeKnowledgeRunV1,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  decodeCanonicalCbor,
  deserializeKnowledgeRunV1,
  digestDomain,
  failKnowledgeRunV1,
  resumeKnowledgeRunV1,
  serializeKnowledgeRunV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunAuthorityV5,
  verifyKnowledgeRunV1,
} from '../dist/index.js';

function initialRun() {
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('run image'), meta: {} }] });
  return createKnowledgeRunV1({ agentId: 'research-agent', imageStateRoot: image.stateRoot, input: { prompt: 'summarize', options: { topK: 3 } }, createdAt: 100 });
}

test('V5 durable run lifecycle is deterministic and resumable', () => {
  const pending = initialRun();
  const started = startKnowledgeRunV1(pending, 101);
  const paused = checkpointKnowledgeRunV1(started, { cursor: 2, pendingTool: 'lookup' }, 110);
  assert.equal(paused.status, 'paused');
  assert.equal(paused.checkpoint.sequence, 2);
  const resumed = resumeKnowledgeRunV1(paused, 120);
  const completed = completeKnowledgeRunV1(resumed, { answer: 'done' }, 130);
  verifyKnowledgeRunV1(completed);
  assert.equal(completed.status, 'completed');
  assert.equal(completed.sequence, 4);
  assert.equal(completed.events.length, 4);
  assert.deepEqual(deserializeKnowledgeRunV1(serializeKnowledgeRunV1(completed)), completed);
  assert.equal(initialRun().runId, pending.runId);
  assert.equal(initialRun().runRoot, pending.runRoot);
});

test('V5 durable run rejects tampering, invalid transitions, and backward time', () => {
  const pending = initialRun();
  assert.throws(() => resumeKnowledgeRunV1(pending, 101), /checkpoint/i);
  assert.throws(() => completeKnowledgeRunV1(pending, {}, 101), /transition/i);
  const started = startKnowledgeRunV1(pending, 101);
  assert.throws(() => checkpointKnowledgeRunV1(started, {}, 100), /backwards/i);
  const tampered = { ...started, status: 'completed' };
  assert.throws(() => verifyKnowledgeRunV1(tampered), /state transition|status/i);
  const corruptedEvent = { ...started, events: [{ ...started.events[0], payload: { changed: true } }] };
  assert.throws(() => verifyKnowledgeRunV1(corruptedEvent), /journal|root/i);
});

function sealEvent(body) {
  return {
    ...body,
    id: digestDomain('run-event', canonicalCbor(body)),
  };
}

function sealRun(runWithoutRoot) {
  const cbor = {
    agentId: runWithoutRoot.agentId,
    createdAt: runWithoutRoot.createdAt,
    events: runWithoutRoot.events.map((event) => ({
      at: event.at,
      id: event.id,
      kind: event.kind,
      payload: event.payload,
      runId: event.runId,
      sequence: event.sequence,
      version: event.version,
    })),
    imageStateRoot: runWithoutRoot.imageStateRoot,
    inputRoot: runWithoutRoot.inputRoot,
    runId: runWithoutRoot.runId,
    sequence: runWithoutRoot.sequence,
    status: runWithoutRoot.status,
    updatedAt: runWithoutRoot.updatedAt,
    version: runWithoutRoot.version,
  };
  if (runWithoutRoot.checkpoint) {
    cbor.checkpoint = {
      sequence: runWithoutRoot.checkpoint.sequence,
      state: runWithoutRoot.checkpoint.state,
      stateRoot: runWithoutRoot.checkpoint.stateRoot,
    };
  }
  return {
    ...runWithoutRoot,
    runRoot: digestDomain('run', canonicalCbor(cbor)),
  };
}

test('V5 durable run verifier rejects checkpoint rollback, dropped checkpoints, and mismatched resume state roots', () => {
  const pending = initialRun();
  const started = startKnowledgeRunV1(pending, 101);
  const paused1 = checkpointKnowledgeRunV1(started, { step: 1 }, 110);
  const resumed1 = resumeKnowledgeRunV1(paused1, 120);
  const paused2 = checkpointKnowledgeRunV1(resumed1, { step: 2 }, 130);
  verifyKnowledgeRunV1(paused2);

  // 1. Stale checkpoint rollback: re-seal run with checkpoint from seq 2 instead of latest seq 4.
  const rolledBack = sealRun({ ...paused2, checkpoint: paused1.checkpoint });
  assert.throws(() => verifyKnowledgeRunV1(rolledBack), /checkpoint/i);
  assert.throws(() => deserializeKnowledgeRunV1(canonicalCbor(rolledBack)), /checkpoint/i);

  // 2. Dropped checkpoint on a paused run (and on a completed run with prior checkpoints).
  const { checkpoint: _dropped, ...withoutCheckpoint } = paused1;
  const droppedPaused = sealRun(withoutCheckpoint);
  assert.throws(() => verifyKnowledgeRunV1(droppedPaused), /checkpoint/i);
  assert.throws(() => deserializeKnowledgeRunV1(canonicalCbor(droppedPaused)), /checkpoint/i);

  const completed = completeKnowledgeRunV1(resumed1, { answer: 'ok' }, 140);
  const { checkpoint: _droppedCompleted, ...completedWithoutCheckpoint } = completed;
  assert.throws(() => verifyKnowledgeRunV1(sealRun(completedWithoutCheckpoint)), /checkpoint/i);

  // 3. Forged run.resumed event pointing at a different stateRoot than the preceding checkpoint.
  const forgedResumeEvent = sealEvent({
    at: 120,
    kind: 'run.resumed',
    payload: { stateRoot: `sha256-${'0'.repeat(64)}` },
    runId: paused1.runId,
    sequence: 3,
    version: 1,
  });
  const forgedResumeRun = sealRun({
    ...paused1,
    status: 'running',
    sequence: 3,
    updatedAt: 120,
    events: [...paused1.events, forgedResumeEvent],
  });
  assert.throws(() => verifyKnowledgeRunV1(forgedResumeRun), /resume|checkpoint/i);

  // 4. Unexpected null checkpoint on a pending run.
  const nullCheckpointPending = { ...pending, checkpoint: null };
  assert.throws(() => verifyKnowledgeRunV1(nullCheckpointPending), /checkpoint/i);
});

test('V5 durable run verifier rejects negative, backward, and unbound timestamps as well as malformed payloads', () => {
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('ts test'), meta: {} }] });
  const pending = initialRun();

  // 1. Negative createdAt.
  const negativeRunId = digestDomain('run-id', canonicalCbor({
    agentId: 'research-agent',
    createdAt: -1,
    imageStateRoot: image.stateRoot,
    inputRoot: pending.inputRoot,
    version: 1,
  }));
  const negativeRun = sealRun({
    version: 1,
    runId: negativeRunId,
    agentId: 'research-agent',
    imageStateRoot: image.stateRoot,
    inputRoot: pending.inputRoot,
    createdAt: -1,
    updatedAt: -1,
    status: 'pending',
    sequence: 0,
    events: [],
  });
  assert.throws(() => verifyKnowledgeRunV1(negativeRun), /time|malformed|durable run/i);

  // 2. Event timestamp earlier than createdAt.
  const earlyStart = sealEvent({
    at: 50,
    kind: 'run.started',
    payload: {},
    runId: pending.runId,
    sequence: 1,
    version: 1,
  });
  const earlyRun = sealRun({
    ...pending,
    status: 'running',
    sequence: 1,
    updatedAt: 100,
    events: [earlyStart],
  });
  assert.throws(() => verifyKnowledgeRunV1(earlyRun), /backwards|time|updatedAt/i);

  // 3. Journal event timestamps moving backward (seq 1 at 120 -> seq 2 at 110).
  const started120 = startKnowledgeRunV1(pending, 120);
  const cpState = { step: 1 };
  const cpStateRoot = digestDomain('run-state', canonicalCbor(cpState));
  const backwardCp = sealEvent({
    at: 110,
    kind: 'run.checkpointed',
    payload: { stateRoot: cpStateRoot },
    runId: started120.runId,
    sequence: 2,
    version: 1,
  });
  const backwardRun = sealRun({
    ...started120,
    status: 'paused',
    sequence: 2,
    updatedAt: 120,
    events: [...started120.events, backwardCp],
    checkpoint: { sequence: 2, stateRoot: cpStateRoot, state: cpState },
  });
  assert.throws(() => verifyKnowledgeRunV1(backwardRun), /backwards|time/i);

  // 4. Forged updatedAt not matching the latest event timestamp (or createdAt when pending).
  const forgedPendingUpdatedAt = sealRun({ ...pending, updatedAt: 150 });
  assert.throws(() => verifyKnowledgeRunV1(forgedPendingUpdatedAt), /updatedAt/i);
  const forgedStartedUpdatedAt = sealRun({ ...started120, updatedAt: 999 });
  assert.throws(() => verifyKnowledgeRunV1(forgedStartedUpdatedAt), /updatedAt/i);

  // 5. Malformed run.failed event with blank error message.
  const blankFail = sealEvent({
    at: 125,
    kind: 'run.failed',
    payload: { error: '   ' },
    runId: started120.runId,
    sequence: 2,
    version: 1,
  });
  const blankFailRun = sealRun({
    ...started120,
    status: 'failed',
    sequence: 2,
    updatedAt: 125,
    events: [...started120.events, blankFail],
  });
  assert.throws(() => verifyKnowledgeRunV1(blankFailRun), /failure message|non-empty/i);

  // 6. Whitespace-only agentId.
  const blankAgentId = digestDomain('run-id', canonicalCbor({
    agentId: '   ',
    createdAt: 100,
    imageStateRoot: image.stateRoot,
    inputRoot: pending.inputRoot,
    version: 1,
  }));
  const blankAgentRun = sealRun({
    version: 1,
    runId: blankAgentId,
    agentId: '   ',
    imageStateRoot: image.stateRoot,
    inputRoot: pending.inputRoot,
    createdAt: 100,
    updatedAt: 100,
    status: 'pending',
    sequence: 0,
    events: [],
  });
  assert.throws(() => verifyKnowledgeRunV1(blankAgentRun), /malformed|agent/i);
});

test('V5 durable run deserialization rejects unknown CBOR keys and accepts valid boundary timelines', () => {
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('boundary'), meta: {} }] });
  const zero = createKnowledgeRunV1({ agentId: 'zero-agent', imageStateRoot: image.stateRoot, input: {}, createdAt: 0 });
  const started = startKnowledgeRunV1(zero, 0);
  const paused = checkpointKnowledgeRunV1(started, { n: 0 }, 0);
  const failedFromPaused = failKnowledgeRunV1(paused, 'stopped', 0);
  verifyKnowledgeRunV1(failedFromPaused);
  assert.deepEqual(deserializeKnowledgeRunV1(serializeKnowledgeRunV1(failedFromPaused)), failedFromPaused);

  // Direct paused -> completed transition permitted by KIP-0020.
  const directCompleteEvent = sealEvent({
    at: 0,
    kind: 'run.completed',
    payload: { ok: true },
    runId: paused.runId,
    sequence: 3,
    version: 1,
  });
  const directCompleted = sealRun({
    ...paused,
    status: 'completed',
    sequence: 3,
    updatedAt: 0,
    events: [...paused.events, directCompleteEvent],
  });
  verifyKnowledgeRunV1(directCompleted);

  // Smuggled unknown CBOR keys on run, event, and checkpoint must fail closed.
  const baseCbor = decodeCanonicalCbor(serializeKnowledgeRunV1(paused));
  assert.throws(
    () => deserializeKnowledgeRunV1(canonicalCbor({ ...baseCbor, smuggled: true })),
    /fields|canonical|malformed/i,
  );
  assert.throws(
    () => deserializeKnowledgeRunV1(canonicalCbor({
      ...baseCbor,
      events: [{ ...baseCbor.events[0], smuggled: true }, ...baseCbor.events.slice(1)],
    })),
    /fields|canonical|malformed/i,
  );
  assert.throws(
    () => deserializeKnowledgeRunV1(canonicalCbor({
      ...baseCbor,
      checkpoint: { ...baseCbor.checkpoint, smuggled: true },
    })),
    /fields|canonical|malformed/i,
  );

  // Rich CBOR state round-trip (nested records, arrays, Uint8Array, safe and >2^53 bigint).
  const richPaused = checkpointKnowledgeRunV1(
    startKnowledgeRunV1(zero, 1),
    { small: 42, big: 9007199254740993n, raw: Uint8Array.from([1, 2, 3]), nested: { list: [1, 'a'] } },
    2,
  );
  const decodedRich = deserializeKnowledgeRunV1(serializeKnowledgeRunV1(richPaused));
  assert.deepEqual(decodedRich, richPaused);

  // Non-record checkpoint state and completion result fail closed.
  assert.throws(() => checkpointKnowledgeRunV1(started, ['bad'], 1), /checkpoint/i);
  assert.throws(() => checkpointKnowledgeRunV1(started, null, 1), /checkpoint/i);
  assert.throws(() => completeKnowledgeRunV1(started, ['bad'], 1), /completion/i);

  // Signed run authority must also fail closed when bound to a rolled-back run.
  const p1 = checkpointKnowledgeRunV1(started, { step: 1 }, 1);
  const r1 = resumeKnowledgeRunV1(p1, 2);
  const p2 = checkpointKnowledgeRunV1(r1, { step: 2 }, 3);
  const rolledBack = sealRun({ ...p2, checkpoint: p1.checkpoint });
  const envelope = {
    version: 1,
    issuer: 'root',
    subject: 'zero-agent',
    runId: rolledBack.runId,
    runRoot: rolledBack.runRoot,
    imageStateRoot: rolledBack.imageStateRoot,
    issuedAt: 1,
    expiresAt: 100,
    algorithm: 'test',
    keyId: 'k1',
    signature: Uint8Array.from([1]),
  };
  assert.throws(
    () => verifyKnowledgeRunAuthorityV5(rolledBack, envelope, {
      now: 10,
      resolveKey: () => Uint8Array.from([1]),
      verifySignature: () => true,
    }),
    /checkpoint/i,
  );

  // Missing stateRoot on run.checkpointed or run.resumed fails closed.
  const missingCpStateRoot = sealEvent({
    at: 2,
    kind: 'run.checkpointed',
    payload: {},
    runId: started.runId,
    sequence: 2,
    version: 1,
  });
  assert.throws(
    () => verifyKnowledgeRunV1(sealRun({
      ...started,
      status: 'paused',
      sequence: 2,
      updatedAt: 2,
      events: [...started.events, missingCpStateRoot],
    })),
    /checkpoint/i,
  );

  const missingResumeStateRoot = sealEvent({
    at: 2,
    kind: 'run.resumed',
    payload: {},
    runId: p1.runId,
    sequence: 3,
    version: 1,
  });
  assert.throws(
    () => verifyKnowledgeRunV1(sealRun({
      ...p1,
      status: 'running',
      sequence: 3,
      updatedAt: 2,
      events: [...p1.events, missingResumeStateRoot],
    })),
    /resume|checkpoint/i,
  );
});
