import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  executeKnowledgeAgentRunV1,
} from '../dist/index.js';

test('executeKnowledgeAgentRunV1 snapshots input once via internal TypedArray slots before inputRoot check', async () => {
  const image = createKnowledgeImageV5({ objects: [] });
  const payload = Uint8Array.from([1, 2, 3, 4]);
  const run = createKnowledgeRunV1({
    agentId: 'agent-1',
    imageStateRoot: image.stateRoot,
    input: { data: payload, label: 'original' },
    createdAt: 100,
  });

  // Getter TOCTOU flipping input.label after inputRoot check must only be read once.
  let labelReads = 0;
  const toctouInput = { data: new Uint8Array(payload) };
  Object.defineProperty(toctouInput, 'label', {
    enumerable: true,
    get() {
      labelReads += 1;
      return labelReads === 1 ? 'original' : 'tampered';
    },
  });

  // Shadowed buffer/Symbol.iterator on input.data must copy via internal slots.
  let iterCalls = 0;
  Object.defineProperty(toctouInput.data, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(toctouInput.data, Symbol.iterator, {
    value() {
      iterCalls += 1;
      throw new Error('custom iterator should not be called');
    },
  });

  let seenLabel;
  let seenBytes;
  const res = await executeKnowledgeAgentRunV1({
    run,
    input: toctouInput,
    now: () => 200,
    executeStep: ({ input }) => {
      seenLabel = input.label;
      seenBytes = input.data;
      return { kind: 'complete', result: { ok: true } };
    },
  });
  assert.equal(res.status, 'completed');
  assert.equal(labelReads, 1);
  assert.equal(iterCalls, 0);
  assert.equal(seenLabel, 'original');
  assert.deepEqual([...seenBytes], [1, 2, 3, 4]);

  // Detached Uint8Array in input must fail closed.
  const ab = new ArrayBuffer(4);
  const detached = new Uint8Array(ab);
  detached.set([1, 2, 3, 4]);
  structuredClone(ab, { transfer: [ab] });
  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1({
        run,
        input: { data: detached, label: 'original' },
        now: () => 200,
        executeStep: () => ({ kind: 'complete', result: { ok: true } }),
      }),
    /detached/i
  );
});
