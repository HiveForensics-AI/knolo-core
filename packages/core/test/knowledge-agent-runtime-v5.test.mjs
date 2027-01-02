import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkpointKnowledgeRunV1,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  deserializeKnowledgeRunV1,
  executeKnowledgeAgentRunV1,
  failKnowledgeRunV1,
  resumeKnowledgeRunV1,
  serializeKnowledgeRunV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunV1,
} from '../dist/index.js';
import { DurableKnowledgeRunStoreV5 } from '../dist/node.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function run() {
  const image = createKnowledgeImageV5({ objects: [{ kind: 'metadata', bytes: new TextEncoder().encode('agent runtime'), meta: {} }] });
  return createKnowledgeRunV1({ agentId: 'universal-agent', imageStateRoot: image.stateRoot, input: { task: 'lookup' }, createdAt: 1 });
}

const allowedAgent = { id: 'universal-agent', version: 1, systemPrompt: ['Use tools carefully.'], retrievalDefaults: { namespace: ['default'] }, toolPolicy: { mode: 'allow', tools: ['search'] } };

test('V5 agent runtime orchestrates injected tools and durable checkpoints', async () => {
  const initial = run();
  let clock = 10;
  const first = await executeKnowledgeAgentRunV1({
    run: initial,
    input: { task: 'lookup' },
    agent: allowedAgent,
    now: () => clock++,
    executeStep: ({ lastToolResult, state }) => lastToolResult ? { kind: 'checkpoint', state: { ...state, found: lastToolResult.output } } : { kind: 'tool', call: { type: 'tool_call', callId: 'call-1', tool: 'search', args: { q: 'knolo' } } },
    executeTool: (call) => ({ type: 'tool_result', callId: call.callId, tool: call.tool, ok: true, output: 'result-1' }),
  });
  assert.equal(first.status, 'paused');
  assert.equal(first.toolCalls.length, 1);
  assert.equal(first.toolResults[0].output, 'result-1');
  verifyKnowledgeRunV1(first.run);

  const second = await executeKnowledgeAgentRunV1({
    run: first.run,
    input: { task: 'lookup' },
    now: () => clock++,
    executeStep: ({ state }) => ({ kind: 'complete', result: { ...state, answer: 'done' } }),
  });
  assert.equal(second.status, 'completed');
  assert.equal(second.run.checkpoint.state.found, 'result-1');
  verifyKnowledgeRunV1(second.run);
});

test('V5 agent runtime enforces tool policy, input binding, and step limits', async () => {
  const denied = await executeKnowledgeAgentRunV1({
    run: run(),
    input: { task: 'lookup' },
    agent: allowedAgent,
    now: () => 5,
    executeStep: () => ({ kind: 'tool', call: { type: 'tool_call', callId: 'call-1', tool: 'write', args: {} } }),
    executeTool: () => ({ type: 'tool_result', callId: 'call-1', tool: 'write', ok: true }),
  });
  assert.equal(denied.status, 'failed');
  assert.match(denied.run.events.at(-1).payload.error, /does not allow/i);
  await assert.rejects(() => executeKnowledgeAgentRunV1({ run: run(), input: { task: 'different' }, executeStep: () => ({ kind: 'complete' }) }), /input root/i);

  let toolCounter = 0;
  const limited = await executeKnowledgeAgentRunV1({
    run: run(),
    input: { task: 'lookup' },
    now: () => 5,
    maxSteps: 2,
    executeStep: () => ({ kind: 'tool', call: { type: 'tool_call', callId: `call-${++toolCounter}`, tool: 'search', args: {} } }),
    executeTool: (call) => ({ type: 'tool_result', callId: call.callId, tool: call.tool, ok: true }),
  });
  assert.equal(limited.status, 'failed');
  assert.match(limited.run.events.at(-1).payload.error, /maxSteps/i);
});

test('V5 agent runtime persists through the Node durable run store', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-agent-runtime-'));
  const path = join(directory, 'run.v5');
  try {
    const store = DurableKnowledgeRunStoreV5.open(path, run());
    let clock = 20;
    const first = await executeKnowledgeAgentRunV1({ run: store.snapshot(), input: { task: 'lookup' }, now: () => clock++, persist: (next) => store.update(next), executeStep: () => ({ kind: 'checkpoint', state: { phase: 'saved' } }) });
    assert.equal(first.status, 'paused');
    const second = await executeKnowledgeAgentRunV1({ run: store.snapshot(), input: { task: 'lookup' }, now: () => clock++, persist: (next) => store.update(next), executeStep: () => ({ kind: 'complete', result: { phase: 'done' } }) });
    assert.equal(second.status, 'completed');
    assert.equal(store.snapshot().status, 'completed');
    store.close();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('V5 agent runtime verifies running runs before executing steps or tools and isolates checkpoint state', async () => {
  const started = startKnowledgeRunV1(run(), 2);
  let stepCalled = false;
  let toolCalled = false;
  const tamperedRunning = {
    ...started,
    runRoot: `sha256-${'0'.repeat(64)}`,
    checkpoint: {
      sequence: 1,
      stateRoot: `sha256-${'0'.repeat(64)}`,
      state: { injected: true },
    },
  };
  await assert.rejects(
    () => executeKnowledgeAgentRunV1({
      run: tamperedRunning,
      input: { task: 'lookup' },
      now: () => 5,
      executeStep: () => {
        stepCalled = true;
        return { kind: 'tool', call: { type: 'tool_call', callId: 'call-1', tool: 'search', args: {} } };
      },
      executeTool: (call) => {
        toolCalled = true;
        return { type: 'tool_result', callId: call.callId, tool: call.tool, ok: true };
      },
    }),
    /checkpoint|root|malformed/i,
  );
  assert.equal(stepCalled, false);
  assert.equal(toolCalled, false);

  // Resuming a valid running run with an existing checkpoint isolates in-place step state mutations from run.checkpoint.state.
  const paused = checkpointKnowledgeRunV1(started, { nested: { count: 1 } }, 3);
  const running = resumeKnowledgeRunV1(paused, 4);
  const finished = await executeKnowledgeAgentRunV1({
    run: running,
    input: { task: 'lookup' },
    now: () => 5,
    executeStep: ({ state }) => {
      state.nested.count = 2;
      return { kind: 'complete', result: { count: state.nested.count } };
    },
  });
  assert.equal(finished.status, 'completed');
  verifyKnowledgeRunV1(finished.run);
  assert.equal(finished.run.checkpoint.state.nested.count, 1);
  assert.equal(finished.run.events.at(-1).payload.count, 2);
});

test('V5 agent runtime fails closed on malformed options, inherited step fields, and post-terminal persist errors', async () => {
  // Falsy malformed agent must fail closed instead of silently bypassing tool policy checks.
  for (const badAgent of [null, false, '', 0, []]) {
    await assert.rejects(
      () => executeKnowledgeAgentRunV1({
        run: run(),
        input: { task: 'lookup' },
        agent: badAgent,
        executeStep: () => ({ kind: 'complete' }),
      }),
      /AgentDefinitionV1/i,
    );
  }

  // Non-function clock, executeTool, or persist options fail cleanly before starting the run.
  await assert.rejects(
    () => executeKnowledgeAgentRunV1({ run: run(), input: { task: 'lookup' }, now: 123, executeStep: () => ({ kind: 'complete' }) }),
    /clock must be a function/i,
  );
  await assert.rejects(
    () => executeKnowledgeAgentRunV1({ run: run(), input: { task: 'lookup' }, executeTool: 'bad', executeStep: () => ({ kind: 'complete' }) }),
    /executeTool must be a function/i,
  );
  await assert.rejects(
    () => executeKnowledgeAgentRunV1({ run: run(), input: { task: 'lookup' }, persist: 'bad', executeStep: () => ({ kind: 'complete' }) }),
    /persist must be a function/i,
  );

  // Prototype-inherited step fields must be rejected instead of accepted as valid steps.
  const inheritedComplete = await executeKnowledgeAgentRunV1({
    run: run(),
    input: { task: 'lookup' },
    now: () => 5,
    executeStep: () => Object.create({ kind: 'complete', result: { ok: true } }),
  });
  assert.equal(inheritedComplete.status, 'failed');
  assert.match(inheritedComplete.run.events.at(-1).payload.error, /invalid step/i);

  const inheritedCheckpoint = await executeKnowledgeAgentRunV1({
    run: run(),
    input: { task: 'lookup' },
    now: () => 5,
    executeStep: () => Object.assign(Object.create({ state: { leaked: true } }), { kind: 'checkpoint' }),
  });
  assert.equal(inheritedCheckpoint.status, 'failed');
  assert.match(inheritedCheckpoint.run.events.at(-1).payload.error, /invalid checkpoint step/i);

  // Persistence failures when saving a completed/checkpointed run must surface directly without rewriting the run to failed.
  const persistedStatuses = [];
  await assert.rejects(
    () => executeKnowledgeAgentRunV1({
      run: run(),
      input: { task: 'lookup' },
      now: () => 5,
      persist: (next) => {
        persistedStatuses.push(next.status);
        if (next.status === 'completed') throw new Error('disk full');
      },
      executeStep: () => ({ kind: 'complete', result: { answer: 'ok' } }),
    }),
    /disk full/i,
  );
  assert.deepEqual(persistedStatuses, ['running', 'completed']);
});

test('V5 agent runtime records a failure whose error text holds half an emoji', async () => {
  // V8 quotes a single UTF-16 unit here: Unexpected token '\ud83c', "🎉 Here is"... is not valid JSON
  const persisted = [];
  const failed = await executeKnowledgeAgentRunV1({
    run: run(),
    input: { task: 'lookup' },
    now: () => 5,
    persist: (next) => { persisted.push(next.status); },
    executeStep: () => ({ kind: 'complete', result: JSON.parse('🎉 Here is the JSON you asked for') }),
  });
  assert.equal(failed.status, 'failed');
  assert.deepEqual(persisted, ['running', 'failed']);
  assert.match(failed.run.events.at(-1).payload.error, /JSON/);
  verifyKnowledgeRunV1(failed.run);

  // Only the lone half is replaced; whole emoji are recorded unchanged.
  const started = startKnowledgeRunV1(run(), 2);
  const cut = failKnowledgeRunV1(started, `🎉 ok, cut ${'🎉'.slice(0, 1)}`, 3);
  assert.equal(cut.events.at(-1).payload.error, '🎉 ok, cut \uFFFD');
  const reopened = deserializeKnowledgeRunV1(serializeKnowledgeRunV1(cut));
  assert.equal(reopened.runRoot, cut.runRoot);
  assert.deepEqual(reopened.events.at(-1).payload, cut.events.at(-1).payload);
});
