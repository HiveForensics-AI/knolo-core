import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {
  checkpointKnowledgeRunV1,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  startKnowledgeRunV1,
} from '../dist/index.js';
import { DurableKnowledgeRunStoreV5 } from '../dist/node.js';

function makeRun() {
  const image = createKnowledgeImageV5({
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('run-node'), meta: {} }],
  });
  return createKnowledgeRunV1({
    agentId: 'node-agent',
    imageStateRoot: image.stateRoot,
    input: { task: 'check' },
    createdAt: 10,
  });
}

test('DurableKnowledgeRunStoreV5 rejects exotic built-ins, dot-segment/lone-surrogate paths, and mutating event arrays', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-s-core-a-runstore-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const baseRun = makeRun();

  // Dot-segment directory paths and lone surrogates rejected before lock creation
  for (const badPath of [`${dir}/.`, `${dir}\\..`, join(dir, 'bad-\uD800.v5')]) {
    assert.throws(
      () => DurableKnowledgeRunStoreV5.open(badPath, baseRun),
      /filePath|directory/i,
    );
  }

  // Prototype-stripped / tag-spoofed Errors, arguments, WeakRef rejected (#2041)
  const strippedError = Object.assign(new Error('x'), baseRun);
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), baseRun);
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  const argsObj = Object.assign((function () { return arguments; })(), baseRun);
  const weakRefObj = Object.assign(new WeakRef({}), baseRun);
  Object.setPrototypeOf(weakRefObj, null);

  for (const exotic of [strippedError, tagSpoofedError, argsObj, weakRefObj]) {
    const p = join(dir, 'exotic.v5');
    assert.throws(
      () => DurableKnowledgeRunStoreV5.open(p, exotic),
      /Malformed V5 durable run/i,
    );
    assert.equal(existsSync(`${p}.lock`), false);
  }

  // Mid-loop events.length mutation rejected
  const started = startKnowledgeRunV1(baseRun, 11);
  const mutEvents = [started.events[0], started.events[0]];
  Object.defineProperty(mutEvents, 0, {
    enumerable: true,
    get() {
      mutEvents.length = 1;
      return started.events[0];
    },
  });
  const mutPath = join(dir, 'mut.v5');
  assert.throws(
    () => DurableKnowledgeRunStoreV5.open(mutPath, { ...started, events: mutEvents }),
    /Malformed V5 durable run/i,
  );
  assert.equal(existsSync(`${mutPath}.lock`), false);
});

test('DurableKnowledgeRunStoreV5 copies Uint8Array via intrinsic slots ignoring Symbol.iterator/buffer shadows and rejects zero-length detached buffers', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-s-core-a-runslots-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const baseRun = makeRun();
  const started = startKnowledgeRunV1(baseRun, 11);
  const paused = checkpointKnowledgeRunV1(started, { raw: new Uint8Array([7, 8, 9]) }, 12);

  // Shadowed Symbol.iterator and buffer/byteOffset/byteLength on checkpoint bytes ignored via intrinsic slots
  const padded = new Uint8Array([99, 7, 8, 9, 88]);
  const sub = padded.subarray(1, 4);
  Object.defineProperty(sub, Symbol.iterator, {
    value() {
      throw new Error('iterator must not be invoked');
    },
    configurable: true,
  });
  Object.defineProperty(sub, 'buffer', { value: new ArrayBuffer(1), configurable: true });
  Object.defineProperty(sub, 'byteOffset', { value: 0, configurable: true });
  Object.defineProperty(sub, 'byteLength', { value: 1, configurable: true });

  const slotRun = {
    ...paused,
    checkpoint: { ...paused.checkpoint, state: { raw: sub } },
  };
  const slotPath = join(dir, 'slot.v5');
  const store = DurableKnowledgeRunStoreV5.open(slotPath, slotRun);
  try {
    assert.deepEqual([...store.snapshot().checkpoint.state.raw], [7, 8, 9]);

    // Zero-length detached ArrayBuffer rejected cleanly in update() (Node 20 & 22 safe)
    const zeroAb = new ArrayBuffer(0);
    const detachedZero = new Uint8Array(zeroAb);
    structuredClone(zeroAb, { transfer: [zeroAb] });
    const zeroPaused = checkpointKnowledgeRunV1(started, { raw: new Uint8Array(0) }, 12);
    assert.throws(
      () =>
        store.update({
          ...zeroPaused,
          checkpoint: { ...zeroPaused.checkpoint, state: { raw: detachedZero } },
        }),
      /Malformed V5 durable run/i,
    );
  } finally {
    store.close();
  }

  // Cross-realm plain run accepted
  const crossRun = vm.runInNewContext(`(${JSON.stringify(baseRun)})`);
  const crossPath = join(dir, 'cross.v5');
  const crossStore = DurableKnowledgeRunStoreV5.open(crossPath, crossRun);
  try {
    assert.equal(crossStore.runId, baseRun.runId);
  } finally {
    crossStore.close();
  }
});
