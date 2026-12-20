import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import {
  canonicalCbor,
  checkpointKnowledgeRunV1,
  createKnowledgeRunV1,
  deserializeKnowledgeRunV1,
  digestDomain,
  serializeKnowledgeRunV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunV1,
} from '../dist/index.js';

const IMAGE_ROOT = 'sha256-' + '1'.repeat(64);

function makeRunningRun() {
  const created = createKnowledgeRunV1({
    agentId: 'agent-1',
    imageStateRoot: IMAGE_ROOT,
    input: { prompt: 'hello' },
    createdAt: 1000,
  });
  return startKnowledgeRunV1(created, 1001);
}

test('verifyKnowledgeRunV1 snapshots status once and rejects forged runRoot from mutating getter', () => {
  const base = makeRunningRun();
  const forgedRoot = digestDomain(
    'run',
    canonicalCbor({
      agentId: base.agentId,
      createdAt: base.createdAt,
      events: base.events,
      imageStateRoot: base.imageStateRoot,
      inputRoot: base.inputRoot,
      runId: base.runId,
      sequence: base.sequence,
      status: 'completed',
      updatedAt: base.updatedAt,
      version: base.version,
    }),
  );

  let statusReads = 0;
  const tampered = { ...base, runRoot: forgedRoot };
  Object.defineProperty(tampered, 'status', {
    enumerable: true,
    get() {
      statusReads += 1;
      return statusReads <= 2 ? 'running' : 'completed';
    },
  });

  assert.throws(() => verifyKnowledgeRunV1(tampered), /V5 durable run root mismatch/);
  assert.equal(statusReads, 1);
});

test('serializeKnowledgeRunV1 snapshots run fields once and emits valid canonical bytes', () => {
  const base = makeRunningRun();
  let agentReads = 0;
  const tampered = { ...base };
  Object.defineProperty(tampered, 'agentId', {
    enumerable: true,
    get() {
      agentReads += 1;
      return agentReads === 1 ? 'agent-1' : 'TAMPERED-AGENT';
    },
  });

  const bytes = serializeKnowledgeRunV1(tampered);
  assert.equal(agentReads, 1);
  const decoded = deserializeKnowledgeRunV1(bytes);
  assert.equal(decoded.agentId, 'agent-1');
});

test('createKnowledgeRunV1 snapshots options once and rejects prototype-stripped built-ins and arguments', () => {
  let agentReads = 0;
  const opts = {
    imageStateRoot: IMAGE_ROOT,
    input: { step: 1 },
    createdAt: 1000,
  };
  Object.defineProperty(opts, 'agentId', {
    enumerable: true,
    get() {
      agentReads += 1;
      return agentReads === 1 ? 'agent-once' : '';
    },
  });
  const created = createKnowledgeRunV1(opts);
  assert.equal(agentReads, 1);
  assert.equal(created.agentId, 'agent-once');
  verifyKnowledgeRunV1(created);

  const strippedDate = Object.setPrototypeOf(new Date(), Object.prototype);
  assert.throws(
    () => createKnowledgeRunV1({ agentId: 'a', imageStateRoot: IMAGE_ROOT, input: { d: strippedDate }, createdAt: 1000 }),
    /Malformed V5 run input/,
  );

  const argsObj = (function () { return arguments; })();
  assert.throws(
    () => createKnowledgeRunV1({ agentId: 'a', imageStateRoot: IMAGE_ROOT, input: argsObj, createdAt: 1000 }),
    /Malformed V5 run input/,
  );
});

test('checkpointKnowledgeRunV1 reads state once, copies Uint8Array via internal slots, and rejects detached buffers and -0', () => {
  const run = makeRunningRun();
  const blob = new Uint8Array([1, 2]);
  Object.defineProperty(blob, Symbol.iterator, {
    value() {
      return [9, 9, 9, 9][Symbol.iterator]();
    },
  });

  let fieldReads = 0;
  const state = { blob };
  Object.defineProperty(state, 'count', {
    enumerable: true,
    get() {
      fieldReads += 1;
      return fieldReads === 1 ? 7 : Number.NaN;
    },
  });

  const paused = checkpointKnowledgeRunV1(run, state, 1005);
  assert.equal(fieldReads, 1);
  assert.equal(paused.checkpoint.state.count, 7);
  assert.deepEqual(Array.from(paused.checkpoint.state.blob), [1, 2]);
  verifyKnowledgeRunV1(paused);

  assert.throws(() => checkpointKnowledgeRunV1(run, { zero: -0 }, 1005), /Malformed V5 run checkpoint/);

  const ab = new ArrayBuffer(4);
  const detachedView = new Uint8Array(ab);
  ab.transfer();
  assert.throws(() => checkpointKnowledgeRunV1(run, { detachedView }, 1005), /Malformed V5 run checkpoint/);
});

test('deserializeKnowledgeRunV1 accepts cross-realm Uint8Array and rejects detached buffers', () => {
  const bytes = serializeKnowledgeRunV1(makeRunningRun());
  const crossRealm = vm.runInNewContext('new Uint8Array(src)', { src: Array.from(bytes) });
  const restored = deserializeKnowledgeRunV1(crossRealm);
  assert.equal(restored.agentId, 'agent-1');

  const ab = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(ab).set(bytes);
  const detached = new Uint8Array(ab);
  ab.transfer();
  assert.throws(() => deserializeKnowledgeRunV1(detached), /Malformed V5 durable run bytes/);
});
