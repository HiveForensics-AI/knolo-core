import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  appendPatch,
  deserializePatchPack,
  mergePatchPacks,
  serializePatchPack,
} from '../dist/index.js';

const BASE_FP = 'fp-test-01';

test('deserializePatchPack reads intrinsic Uint8Array slots, rejects detached/non-Uint8Array/invalid UTF-8 and own __proto__', () => {
  const valid = {
    version: 1,
    baseFingerprint: BASE_FP,
    ops: [{ op: 'remove', id: 'd1', ts: 1, actor: 'alice' }],
  };
  const encoded = serializePatchPack(valid);

  // Shadowed buffer/byteOffset/byteLength ignored via intrinsic slots
  const padded = new Uint8Array(encoded.length + 4);
  padded.set(encoded, 2);
  const sub = padded.subarray(2, 2 + encoded.length);
  Object.defineProperty(sub, 'buffer', { value: new ArrayBuffer(1), configurable: true });
  Object.defineProperty(sub, 'byteOffset', { value: 0, configurable: true });
  Object.defineProperty(sub, 'byteLength', { value: 1, configurable: true });
  assert.deepEqual(deserializePatchPack(sub), valid);

  // Cross-realm Uint8Array accepted
  const crossBytes = vm.runInNewContext(
    `new Uint8Array(${JSON.stringify([...encoded])})`,
  );
  assert.deepEqual(deserializePatchPack(crossBytes), valid);

  // Non-Uint8Array rejected
  for (const bad of ['{}', [], new Int32Array([1]), null, {}]) {
    assert.throws(() => deserializePatchPack(bad), /Uint8Array/i);
  }

  // Detached ArrayBuffer rejected (Node 20 & 22 safe)
  const ab = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength);
  const detached = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  assert.throws(() => deserializePatchPack(detached), /detached/i);

  // Invalid UTF-8 rejected fatally
  const invalidUtf8 = Uint8Array.from([
    ...new TextEncoder().encode('{"version":1,"baseFingerprint":"fp","ops":[{"op":"remove","id":"'),
    0xff,
    ...new TextEncoder().encode('","ts":1,"actor":"a"}]}'),
  ]);
  assert.throws(() => deserializePatchPack(invalidUtf8), /invalid patch pack/i);

  // Own __proto__ rejected
  const protoPayload = new TextEncoder().encode(
    '{"version":1,"baseFingerprint":"fp","ops":[],"__proto__":{"polluted":true}}',
  );
  assert.throws(() => deserializePatchPack(protoPayload), /invalid patch pack/i);
});

test('patch_pack rejects exotic built-ins, sparse/mutating ops, inherited fields, normalizes -0, and sorts deterministically by code unit', () => {
  const validPack = {
    version: 1,
    baseFingerprint: BASE_FP,
    ops: [],
  };

  // Exotic built-ins rejected (#2041)
  const strippedError = Object.assign(new Error('x'), validPack);
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), validPack);
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, { value: 'Object', configurable: true });
  const argsObj = Object.assign((function () { return arguments; })(), validPack);
  const weakRefObj = Object.assign(new WeakRef({}), validPack);
  Object.setPrototypeOf(weakRefObj, null);

  for (const exotic of [strippedError, tagSpoofedError, argsObj, weakRefObj]) {
    assert.throws(() => serializePatchPack(exotic), /invalid patch pack/i);
  }

  // Inherited version/baseFingerprint/ops rejected
  const inheritedPack = Object.create(validPack);
  assert.throws(() => serializePatchPack(inheritedPack), /invalid patch pack/i);

  // Sparse ops rejected
  const sparseOps = [{ op: 'remove', id: 'd1', ts: 1, actor: 'a' }, ,];
  assert.throws(
    () => serializePatchPack({ version: 1, baseFingerprint: BASE_FP, ops: sparseOps }),
    /dense/i,
  );

  // Mid-loop ops.length mutation rejected
  const mutOps = [
    { op: 'remove', id: 'd1', ts: 1, actor: 'a' },
    { op: 'remove', id: 'd2', ts: 2, actor: 'a' },
  ];
  Object.defineProperty(mutOps, 0, {
    enumerable: true,
    get() {
      mutOps.length = 1;
      return { op: 'remove', id: 'd1', ts: 1, actor: 'a' };
    },
  });
  assert.throws(
    () => serializePatchPack({ version: 1, baseFingerprint: BASE_FP, ops: mutOps }),
    /invalid patch pack/i,
  );

  // Negative zero normalized to +0, and appendPatch validates base pack cleanly
  const withNegZero = appendPatch(validPack, {
    op: 'remove',
    id: 'z',
    ts: -0,
    actor: 'alice',
  });
  assert.equal(Object.is(withNegZero.ops[0].ts, 0), true);

  // Code-unit tie-breaking distinguishes delimiter collisions and uppercase < lowercase ('B' < 'a')
  const opA = {
    op: 'upsert',
    id: 'd1',
    ts: 1,
    actor: 'B',
    doc: { id: 'd1', text: 'a|b', heading: '' },
  };
  const opB = {
    op: 'upsert',
    id: 'd1',
    ts: 1,
    actor: 'a',
    doc: { id: 'd1', text: 'a', heading: 'b' },
  };
  const opC = {
    op: 'upsert',
    id: 'd1',
    ts: 1,
    actor: 'B',
    doc: { id: 'd1', text: 'a', heading: 'b' },
  };
  const merged = mergePatchPacks(
    { version: 1, baseFingerprint: BASE_FP, ops: [opB, opA] },
    { version: 1, baseFingerprint: BASE_FP, ops: [opC] },
  );
  assert.deepEqual(
    merged.ops.map((o) => [o.actor, o.doc.text, o.doc.heading]),
    [
      ['B', 'a', 'b'],
      ['B', 'a|b', ''],
      ['a', 'a', 'b'],
    ],
  );
});
