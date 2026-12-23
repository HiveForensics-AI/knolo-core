import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  executeKnowledgeAgentRunV1,
} from '../dist/index.js';

function makeRun(input = { task: 'lookup' }) {
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('agent-rt'), meta: {} },
    ],
  });
  return createKnowledgeRunV1({
    agentId: 'universal-agent',
    imageStateRoot: image.stateRoot,
    input,
    createdAt: 1,
  });
}

test('executeKnowledgeAgentRunV1 snapshots input once before inputRoot check and copies bytes via intrinsic slots', async () => {
  let taskReads = 0;
  let seenTask = null;
  const toctouInput = {
    get task() {
      taskReads += 1;
      return taskReads === 1 ? 'lookup' : 'injected-evil';
    },
  };
  const res = await executeKnowledgeAgentRunV1({
    run: makeRun({ task: 'lookup' }),
    input: toctouInput,
    now: () => 5,
    executeStep: ({ input }) => {
      seenTask = input.task;
      return { kind: 'complete', result: { seen: input.task } };
    },
  });
  assert.equal(res.status, 'completed');
  assert.equal(taskReads, 1);
  assert.equal(seenTask, 'lookup');

  // Detached ArrayBuffer inside input bytes rejected cleanly (Node 20 & 22 safe)
  const ab = new ArrayBuffer(4);
  const view = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1({
        run: makeRun({ task: 'lookup' }),
        input: { task: 'lookup', raw: view },
        now: () => 5,
        executeStep: () => ({ kind: 'complete' }),
      }),
    /detached/i,
  );
});

test('executeKnowledgeAgentRunV1 rejects exotic built-ins, mutating toolPolicy.tools, and isolates tool call/result payloads', async () => {
  const baseRun = makeRun();

  // Exotic stripped/tag-spoofed Error as agent or toolPolicy rejected
  const strippedError = Object.assign(new Error('x'), {
    id: 'universal-agent',
    toolPolicy: { mode: 'allow', tools: ['search'] },
  });
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), {
    id: 'universal-agent',
    toolPolicy: { mode: 'allow', tools: ['search'] },
  });
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });

  for (const exoticAgent of [strippedError, tagSpoofedError, new Date(), new WeakRef({})]) {
    await assert.rejects(
      () =>
        executeKnowledgeAgentRunV1({
          run: baseRun,
          input: { task: 'lookup' },
          agent: exoticAgent,
          now: () => 5,
          executeStep: () => ({ kind: 'complete' }),
        }),
      /AgentDefinitionV1/i,
    );
  }

  // Mid-loop tools length mutation in agent.toolPolicy rejected
  const mutTools = ['search', 'cite'];
  Object.defineProperty(mutTools, 0, {
    enumerable: true,
    get() {
      mutTools.length = 1;
      return 'search';
    },
  });
  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1({
        run: baseRun,
        input: { task: 'lookup' },
        agent: { id: 'universal-agent', toolPolicy: { mode: 'allow', tools: mutTools } },
        now: () => 5,
        executeStep: () => ({ kind: 'complete' }),
      }),
    /toolPolicy\.tools/i,
  );

  // Tool call and tool result isolation prevents callback mutation from corrupting recorded history
  const res = await executeKnowledgeAgentRunV1({
    run: makeRun(),
    input: { task: 'lookup' },
    now: () => 10,
    executeStep: ({ lastToolResult }) => {
      if (lastToolResult) {
        lastToolResult.output.tag = 'mutated-by-step';
        return { kind: 'complete', result: { ok: true } };
      }
      return {
        kind: 'tool',
        call: { type: 'tool_call', callId: 'c1', tool: 'search', args: { q: 'orig' } },
      };
    },
    executeTool: (call) => {
      call.args.q = 'mutated-by-tool';
      return {
        type: 'tool_result',
        callId: call.callId,
        tool: call.tool,
        ok: true,
        output: { tag: 'orig-result' },
      };
    },
  });
  assert.equal(res.status, 'completed');
  assert.equal(res.toolCalls[0].args.q, 'orig');
  assert.equal(res.toolResults[0].output.tag, 'orig-result');
});
