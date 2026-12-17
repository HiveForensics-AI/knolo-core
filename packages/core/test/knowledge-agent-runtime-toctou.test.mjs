import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  executeKnowledgeAgentRunV1,
  verifyKnowledgeRunV1,
} from '../dist/index.js';

function makeRun() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('agent runtime toctou'),
        meta: {},
      },
    ],
  });
  return createKnowledgeRunV1({
    agentId: 'universal-agent',
    imageStateRoot: image.stateRoot,
    input: { task: 'lookup', nested: { flag: true } },
    createdAt: 1,
  });
}

test('executeKnowledgeAgentRunV1 snapshots tool calls and agent policy to prevent getter TOCTOU policy bypasses', async () => {
  const agent = {
    id: 'universal-agent',
    version: 1,
    systemPrompt: ['Use allowed tools only.'],
    retrievalDefaults: { namespace: ['default'] },
    toolPolicy: { mode: 'allow', tools: ['search'] },
  };
  let toolReads = 0;
  let executedTool = null;
  const res = await executeKnowledgeAgentRunV1({
    run: makeRun(),
    input: { task: 'lookup', nested: { flag: true } },
    agent,
    now: () => 10,
    executeStep: ({ lastToolResult }) => {
      if (lastToolResult) return { kind: 'complete', result: { ok: true } };
      // Attempt to mutate agent.toolPolicy mid-run; snapshot must ignore this.
      agent.toolPolicy.tools.push('exec_shell');
      const call = { type: 'tool_call', callId: 'c1', args: {} };
      Object.defineProperty(call, 'tool', {
        enumerable: true,
        get() {
          toolReads += 1;
          return toolReads === 1 ? 'search' : 'exec_shell';
        },
      });
      return { kind: 'tool', call };
    },
    executeTool: (call) => {
      executedTool = call.tool;
      return { type: 'tool_result', callId: call.callId, tool: call.tool, ok: true };
    },
  });
  assert.equal(res.status, 'completed');
  assert.equal(toolReads, 1);
  assert.equal(executedTool, 'search');
  assert.equal(res.toolCalls[0].tool, 'search');

  // Verify the mid-run agent.toolPolicy mutation was NOT honored on a direct disallowed call.
  const mutableAgent = {
    ...agent,
    toolPolicy: { mode: 'allow', tools: ['search'] },
  };
  const denied = await executeKnowledgeAgentRunV1({
    run: makeRun(),
    input: { task: 'lookup', nested: { flag: true } },
    agent: mutableAgent,
    now: () => 10,
    executeStep: () => {
      mutableAgent.toolPolicy.tools.push('exec_shell');
      return {
        kind: 'tool',
        call: { type: 'tool_call', callId: 'c2', tool: 'exec_shell', args: {} },
      };
    },
    executeTool: () => ({
      type: 'tool_result',
      callId: 'c2',
      tool: 'exec_shell',
      ok: true,
    }),
  });
  assert.equal(denied.status, 'failed');
  assert.match(denied.run.events.at(-1).payload.error, /does not allow/i);
});

test('executeKnowledgeAgentRunV1 requires own run/input, isolates input mutations, and handles null-prototype or Symbol thrown errors cleanly', async () => {
  const validRun = makeRun();
  const validInput = { task: 'lookup', nested: { flag: true } };

  // Inherited run or input on options must fail closed.
  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1(
        Object.assign(Object.create({ run: validRun }), {
          input: validInput,
          executeStep: () => ({ kind: 'complete' }),
        })
      ),
    /own run/i
  );
  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1(
        Object.assign(Object.create({ input: validInput }), {
          run: validRun,
          executeStep: () => ({ kind: 'complete' }),
        })
      ),
    /own input/i
  );

  // Mutating context.input inside executeStep must not mutate caller input or subsequent steps.
  let seenOnStep2 = null;
  const isolated = await executeKnowledgeAgentRunV1({
    run: makeRun(),
    input: validInput,
    now: () => 10,
    executeStep: ({ input, lastToolResult }) => {
      if (!lastToolResult) {
        input.nested.flag = false;
        return {
          kind: 'tool',
          call: { type: 'tool_call', callId: 'c1', tool: 'search', args: {} },
        };
      }
      seenOnStep2 = input.nested.flag;
      return { kind: 'complete', result: { ok: true } };
    },
    executeTool: (call) => ({
      type: 'tool_result',
      callId: call.callId,
      tool: call.tool,
      ok: true,
    }),
  });
  assert.equal(isolated.status, 'completed');
  assert.equal(validInput.nested.flag, true);
  assert.equal(seenOnStep2, true);

  // Null-prototype object, Symbol, or whitespace-only errors thrown by executeStep must produce a valid failed run instead of crashing.
  for (const thrown of [Object.create(null), Symbol('step-boom'), new Error('   '), '   ']) {
    const failed = await executeKnowledgeAgentRunV1({
      run: makeRun(),
      input: { task: 'lookup', nested: { flag: true } },
      now: () => 10,
      executeStep: () => {
        throw thrown;
      },
    });
    assert.equal(failed.status, 'failed');
    verifyKnowledgeRunV1(failed.run);
  }

  // Malformed agent.toolPolicy must fail closed instead of falling through to deny/allow-all.
  for (const badPolicy of [
    null,
    { mode: 'allowlist', tools: ['search'] },
    { mode: 'allow', tools: 'search' },
    { mode: 'allow', tools: ['   '] },
  ]) {
    await assert.rejects(
      () =>
        executeKnowledgeAgentRunV1({
          run: makeRun(),
          input: { task: 'lookup', nested: { flag: true } },
          agent: { id: 'universal-agent', toolPolicy: badPolicy },
          now: () => 10,
          executeStep: () => ({ kind: 'complete' }),
        }),
      /toolPolicy/i
    );
  }
});
