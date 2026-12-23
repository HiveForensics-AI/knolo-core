import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  checkpointKnowledgeRunV1,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  deserializeKnowledgeRunV1,
  knowledgeRunInputRootV1,
  serializeKnowledgeRunV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunV1,
} from '../dist/index.js';

function makeImage() {
  return createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('run-hardening'), meta: {} }],
  });
}

test('deserializeKnowledgeRunV1 reads intrinsic Uint8Array slots, accepts cross-realm bytes, and rejects detached buffers', () => {
  const image = makeImage();
  const run = createKnowledgeRunV1({
    agentId: 'slot-agent',
    imageStateRoot: image.stateRoot,
    input: { k: 'v' },
    createdAt: 1,
  });
  const wire = serializeKnowledgeRunV1(run);

  // Shadowed buffer/byteOffset/byteLength ignored via intrinsic slots
  const padded = new Uint8Array(wire.length + 4);
  padded.set(wire, 2);
  const sub = padded.subarray(2, 2 + wire.length);
  Object.defineProperty(sub, 'buffer', { value: new ArrayBuffer(1), configurable: true });
  Object.defineProperty(sub, 'byteOffset', { value: 0, configurable: true });
  Object.defineProperty(sub, 'byteLength', { value: 1, configurable: true });
  assert.deepEqual(deserializeKnowledgeRunV1(sub), run);

  // Cross-realm Uint8Array accepted
  const cross = vm.runInNewContext(`new Uint8Array(${JSON.stringify([...wire])})`);
  assert.deepEqual(deserializeKnowledgeRunV1(cross), run);

  // Detached ArrayBuffer rejected (Node 20 & 22 safe)
  const ab = wire.buffer.slice(wire.byteOffset, wire.byteOffset + wire.byteLength);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => deserializeKnowledgeRunV1(detached), /Malformed V5 durable run bytes/i);
});

test('knowledge_run_v5 snapshots getters once, rejects exotic built-ins, cycles, -0 state, and detached checkpoint bytes', () => {
  const image = makeImage();

  // Single-read createKnowledgeRunV1 options
  let agentReads = 0;
  const run = createKnowledgeRunV1({
    get agentId() {
      agentReads += 1;
      return agentReads === 1 ? 'once-agent' : 'tampered';
    },
    imageStateRoot: image.stateRoot,
    input: { count: 1 },
    createdAt: 10,
  });
  assert.equal(agentReads, 1);
  assert.equal(run.agentId, 'once-agent');

  // Single-read verifyKnowledgeRunV1 & serializeKnowledgeRunV1
  let rootReads = 0;
  const getterRun = { ...run };
  Object.defineProperty(getterRun, 'runRoot', {
    enumerable: true,
    get() {
      rootReads += 1;
      return rootReads === 1 ? run.runRoot : `sha256-${'ff'.repeat(32)}`;
    },
  });
  verifyKnowledgeRunV1(getterRun);
  assert.equal(rootReads, 1);

  // Exotic built-ins rejected (#2041)
  const strippedError = Object.assign(new Error('x'), { k: 1 });
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), { k: 1 });
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, { value: 'Object', configurable: true });
  const argsObj = Object.assign((function () { return arguments; })(), { k: 1 });
  const weakRefObj = Object.assign(new WeakRef({}), { k: 1 });
  Object.setPrototypeOf(weakRefObj, null);

  for (const exotic of [strippedError, tagSpoofedError, argsObj, weakRefObj]) {
    assert.throws(() => knowledgeRunInputRootV1(exotic), /Malformed V5 run input/i);
  }

  // Circular reference, -0 in state, and detached Uint8Array in checkpoint rejected
  const started = startKnowledgeRunV1(run, 11);
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(() => checkpointKnowledgeRunV1(started, cyclic, 12), /Malformed V5 run checkpoint/i);
  assert.throws(() => checkpointKnowledgeRunV1(started, { n: -0 }, 12), /Malformed V5 run checkpoint/i);

  const ab = new ArrayBuffer(4);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => checkpointKnowledgeRunV1(started, { raw: detached }, 12), /Malformed V5 run checkpoint/i);

  // Cross-realm plain input accepted
  const crossInput = vm.runInNewContext('({ task: "cross" })');
  assert.match(knowledgeRunInputRootV1(crossInput), /^sha256-[0-9a-f]{64}$/);
});
