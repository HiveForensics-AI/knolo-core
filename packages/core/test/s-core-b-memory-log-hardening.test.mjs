import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendMemoryOp,
  createMemoryLog,
  deserializeMemoryLog,
  mergeMemoryLogs,
  serializeMemoryLog,
} from '../dist/memory/log.js';

function detachArrayBuffer(ab) {
  structuredClone(ab, { transfer: [ab] });
  return ab;
}

test('deserializeMemoryLog enforces intrinsic non-detached Uint8Array and fatal UTF-8', () => {
  const validBytes = serializeMemoryLog(createMemoryLog());
  assert.deepEqual(deserializeMemoryLog(validBytes), { version: 1, ops: [] });

  // Detached Uint8Array rejected
  const backing = new ArrayBuffer(validBytes.length);
  const detachedView = new Uint8Array(backing);
  detachedView.set(validBytes);
  detachArrayBuffer(backing);
  assert.throws(() => deserializeMemoryLog(detachedView));

  // Non-Uint8Array rejected
  for (const bad of [null, 'hello', new Uint16Array(4), new ArrayBuffer(8)]) {
    assert.throws(() => deserializeMemoryLog(bad));
  }

  // Invalid UTF-8 rejected (fatal decode)
  const badUtf8 = new Uint8Array([0xff, 0xfe, 0x7b, 0x7d]);
  assert.throws(() => deserializeMemoryLog(badUtf8));
});

test('memory/log rejects exotic built-ins, huge sparse ops, mid-loop mutation, and missing/non-string op ids', () => {
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const exotic of [
    strippedError,
    argsObj,
    new Date(),
    new Map(),
    Promise.resolve(1),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
  ]) {
    assert.throws(() => serializeMemoryLog(exotic));
    assert.throws(() => appendMemoryOp(exotic, { op: 'forget', ts: 1, actor: 'a', id: 'm1' }));
    assert.throws(() => appendMemoryOp(createMemoryLog(), exotic));
    assert.throws(() => mergeMemoryLogs(exotic, createMemoryLog()));
    assert.throws(() => serializeMemoryLog({ version: 1, ops: [exotic] }));
  }

  // Huge sparse ops rejected immediately
  assert.throws(() => serializeMemoryLog({ version: 1, ops: new Array(10_000_000) }));

  // Mid-loop ops mutation rejected
  const mutatingOps = [{ op: 'forget', ts: 1, actor: 'alice', id: 'm1' }];
  Object.defineProperty(mutatingOps, 0, {
    enumerable: true,
    get() {
      mutatingOps.push({ op: 'forget', ts: 2, actor: 'alice', id: 'm2' });
      return { op: 'forget', ts: 1, actor: 'alice', id: 'm1' };
    },
  });
  assert.throws(() => serializeMemoryLog({ version: 1, ops: mutatingOps }));

  // Missing or non-string ids in forget / label / link must NOT coerce to "undefined"
  assert.throws(() =>
    serializeMemoryLog({ version: 1, ops: [{ op: 'forget', ts: 1, actor: 'alice' }] })
  );
  assert.throws(() =>
    serializeMemoryLog({ version: 1, ops: [{ op: 'forget', ts: 1, actor: 'alice', id: '   ' }] })
  );
  assert.throws(() =>
    serializeMemoryLog({ version: 1, ops: [{ op: 'label', ts: 1, actor: 'alice', labels: ['a'] }] })
  );
  assert.throws(() =>
    serializeMemoryLog({ version: 1, ops: [{ op: 'link', ts: 1, actor: 'alice', from: 'm1', relation: 'rel' }] })
  );
  assert.throws(() =>
    serializeMemoryLog({
      version: 1,
      ops: [{ op: 'link', ts: 1, actor: 'alice', from: 'm1', to: 'm2', relation: 'rel', confidence: '0.5' }],
    })
  );
});
