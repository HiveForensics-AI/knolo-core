import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  checkpointKnowledgeRunV1,
  createKnowledgeRunV1,
  startKnowledgeRunV1,
} from '../dist/index.js';
import { DurableKnowledgeRunStoreV5 } from '../dist/node.js';

const STATE_ROOT = 'sha256-' + 'a'.repeat(64);

test('DurableKnowledgeRunStoreV5 snapshots Uint8Array state values via internal slots without invoking Symbol.iterator', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-run-slots-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const started = startKnowledgeRunV1(
    createKnowledgeRunV1({
      agentId: 'agent-slots',
      imageStateRoot: STATE_ROOT,
      input: { seed: new Uint8Array([1, 2, 3, 4]) },
      createdAt: 100,
    }),
    101
  );
  const baseRun = checkpointKnowledgeRunV1(
    started,
    { blob: new Uint8Array([9, 8, 7, 6]) },
    102
  );

  const payload = new Uint8Array([9, 8, 7, 6]);
  let iteratorCalls = 0;
  Object.defineProperty(payload, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(payload, 'byteOffset', {
    get() {
      return 99999;
    },
  });
  Object.defineProperty(payload, 'byteLength', {
    get() {
      return 0;
    },
  });
  Object.defineProperty(payload, Symbol.iterator, {
    value() {
      iteratorCalls += 1;
      throw new Error('custom iterator should not be called');
    },
  });

  const filePath = join(dir, 'run.v5');
  const store = DurableKnowledgeRunStoreV5.open(filePath, {
    ...baseRun,
    checkpoint: {
      ...baseRun.checkpoint,
      state: { blob: payload },
    },
  });
  try {
    assert.equal(iteratorCalls, 0);
    assert.deepEqual(
      store.snapshot().checkpoint.state.blob,
      new Uint8Array([9, 8, 7, 6])
    );
  } finally {
    store.close();
  }
});

test('DurableKnowledgeRunStoreV5 rejects detached Uint8Array in run state even when buffer property is shadowed', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'knolo-run-detached-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const baseRun = checkpointKnowledgeRunV1(
    startKnowledgeRunV1(
      createKnowledgeRunV1({
        agentId: 'agent-detached',
        imageStateRoot: STATE_ROOT,
        input: { task: 'detached' },
        createdAt: 100,
      }),
      101
    ),
    { blob: new Uint8Array([1, 2, 3, 4]) },
    102
  );

  const ab = new ArrayBuffer(4);
  const detached = new Uint8Array(ab);
  detached.set([1, 2, 3, 4]);
  structuredClone(ab, { transfer: [ab] });
  Object.defineProperty(detached, 'buffer', {
    get() {
      return new ArrayBuffer(4);
    },
  });

  const filePath = join(dir, 'run.v5');
  assert.throws(
    () =>
      DurableKnowledgeRunStoreV5.open(filePath, {
        ...baseRun,
        checkpoint: {
          ...baseRun.checkpoint,
          state: { blob: detached },
        },
      }),
    /Malformed V5 durable run/i
  );
});
