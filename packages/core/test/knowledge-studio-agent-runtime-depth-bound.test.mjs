import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  executeKnowledgeAgentRunV1,
  verifyKnowledgeStudioManagementV5,
} from '../dist/index.js';

function makeDeepObject(depth) {
  const root = {};
  let cur = root;
  for (let i = 0; i < depth; i += 1) {
    cur.a = {};
    cur = cur.a;
  }
  return root;
}

function makeDeepArray(depth) {
  let arr = [];
  for (let i = 0; i < depth; i += 1) {
    arr = [arr];
  }
  return arr;
}

test('verifyKnowledgeStudioManagementV5 rejects deeply nested snapshots without RangeError', () => {
  const image = createKnowledgeImageV5({
    actor: 'test:studio',
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('studio-depth'),
        meta: {},
      },
    ],
  });

  assert.throws(
    () => verifyKnowledgeStudioManagementV5({ image }, makeDeepObject(15000)),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /Malformed V5 Studio management snapshot\./.test(err.message)
  );

  assert.throws(
    () =>
      verifyKnowledgeStudioManagementV5(
        { image },
        { nested: makeDeepArray(15000) }
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /Malformed V5 Studio management snapshot\./.test(err.message)
  );
});

test('executeKnowledgeAgentRunV1 rejects deeply nested inputs without RangeError', async () => {
  const image = createKnowledgeImageV5({
    actor: 'test:agent',
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('agent-depth'),
        meta: {},
      },
    ],
  });
  const run = createKnowledgeRunV1({
    agentId: 'depth-agent',
    imageStateRoot: image.stateRoot,
    input: { task: 'lookup' },
    createdAt: 1,
  });

  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1({
        run,
        input: makeDeepObject(15000),
        now: () => 5,
        executeStep: () => ({ kind: 'complete' }),
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      /V5 CBOR nesting exceeds the limit\./.test(err.message)
  );
});
