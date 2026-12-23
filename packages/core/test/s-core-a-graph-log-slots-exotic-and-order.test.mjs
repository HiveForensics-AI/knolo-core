import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  appendOp,
  applyClaimGraphLog,
  createGraphLog,
  deserializeClaimGraphLog,
  mergeClaimGraphLogs,
  serializeClaimGraphLog,
} from '../dist/index.js';

test('deserializeClaimGraphLog reads intrinsic Uint8Array slots, rejects detached/non-Uint8Array, and blocks own __proto__', () => {
  let log = createGraphLog();
  log = appendOp(log, { op: 'upsert_node', id: 'n1', label: 'Alpha', ts: -0, actor: 'alice' });
  assert.equal(Object.is(log.ops[0].ts, 0), true);

  const bytes = serializeClaimGraphLog(log);

  // Shadowed buffer/byteOffset/byteLength ignored via intrinsic slots
  const padded = new Uint8Array(bytes.length + 4);
  padded.set(bytes, 2);
  const sub = padded.subarray(2, 2 + bytes.length);
  Object.defineProperty(sub, 'buffer', { value: new ArrayBuffer(1), configurable: true });
  Object.defineProperty(sub, 'byteOffset', { value: 0, configurable: true });
  Object.defineProperty(sub, 'byteLength', { value: 1, configurable: true });
  assert.deepEqual(deserializeClaimGraphLog(sub), log);

  // Cross-realm Uint8Array accepted
  const cross = vm.runInNewContext(`new Uint8Array(${JSON.stringify([...bytes])})`);
  assert.deepEqual(deserializeClaimGraphLog(cross), log);

  // Non-Uint8Array rejected
  for (const bad of ['{}', [], new Int32Array([1]), null, {}]) {
    assert.throws(() => deserializeClaimGraphLog(bad), /Invalid ClaimGraphLog/i);
  }

  // Detached ArrayBuffer rejected (Node 20 & 22 safe)
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => deserializeClaimGraphLog(detached), /detached/i);

  // Own __proto__ rejected
  const protoJson = new TextEncoder().encode(
    '{"version":1,"ops":[],"__proto__":{"polluted":true}}',
  );
  assert.throws(() => deserializeClaimGraphLog(protoJson), /Invalid ClaimGraphLog/i);
});

test('graph/log rejects exotic built-ins, sparse/mutating ops, and applies locale-independent code-unit stamp ordering', () => {
  const validLog = createGraphLog();
  const strippedError = Object.assign(new Error('x'), validLog);
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), validLog);
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, { value: 'Object', configurable: true });
  const argsObj = Object.assign((function () { return arguments; })(), validLog);
  const weakRefObj = Object.assign(new WeakRef({}), validLog);
  Object.setPrototypeOf(weakRefObj, null);

  for (const exotic of [strippedError, tagSpoofedError, argsObj, weakRefObj]) {
    assert.throws(() => serializeClaimGraphLog(exotic), /Invalid ClaimGraphLog/i);
  }

  // Sparse ops rejected
  const sparseOps = [{ op: 'tombstone_edge', edgeId: 'e1', ts: 1, actor: 'a' }, ,];
  assert.throws(() => serializeClaimGraphLog({ version: 1, ops: sparseOps }), /Invalid ClaimGraphLog/i);

  // Mid-loop length mutation rejected
  const mutOps = [
    { op: 'tombstone_edge', edgeId: 'e1', ts: 1, actor: 'a' },
    { op: 'tombstone_edge', edgeId: 'e2', ts: 2, actor: 'a' },
  ];
  Object.defineProperty(mutOps, 0, {
    enumerable: true,
    get() {
      mutOps.length = 1;
      return { op: 'tombstone_edge', edgeId: 'e1', ts: 1, actor: 'a' };
    },
  });
  assert.throws(() => serializeClaimGraphLog({ version: 1, ops: mutOps }), /Invalid ClaimGraphLog/i);

  // Code-unit tie-breaking in compareStamp: 'a' (0x61) > 'B' (0x42), independent of localeCompare
  // Same timestamp ts=5: actor 'a' should win over actor 'B' by code-unit order.
  const log = mergeClaimGraphLogs(
    {
      version: 1,
      ops: [{ op: 'upsert_node', id: 'n1', label: 'FromUpperB', ts: 5, actor: 'B' }],
    },
    {
      version: 1,
      ops: [{ op: 'upsert_node', id: 'n1', label: 'FromLowerA', ts: 5, actor: 'a' }],
    },
  );
  const graph = applyClaimGraphLog({ version: 1, nodes: [], edges: [] }, log);
  assert.equal(graph.nodes.find((n) => n.id === 'n1')?.label, 'fromlowera');

  // Inherited meta/blocks on base graph must not spoof isPack
  const spoofedBase = Object.create({ meta: {}, blocks: [] });
  assert.throws(() => applyClaimGraphLog(spoofedBase, createGraphLog()), /Invalid/i);
});
