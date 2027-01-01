import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  checkpointKnowledgeRunV1,
  completeKnowledgeRunV1,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  executeKnowledgeAgentRunV1,
  knowledgeRunToolValueDigestV1,
  recordKnowledgeRunToolCallV1,
  recordKnowledgeRunToolResultV1,
  resumeKnowledgeRunV1,
  serializeKnowledgeRunV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunV1,
} from '../dist/index.js';
import { DurableKnowledgeRunStoreV5 } from '../dist/node.js';

function initialRun() {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('tool run'),
        meta: {},
      },
    ],
  });
  return createKnowledgeRunV1({
    agentId: 'tool-agent',
    imageStateRoot: image.stateRoot,
    input: { task: 'lookup' },
    createdAt: 1,
  });
}

test('default KnowledgeRun serialization stays byte-identical without tool recording', async () => {
  const pending = initialRun();
  const started = startKnowledgeRunV1(pending, 2);
  const before = serializeKnowledgeRunV1(started);
  const executed = await executeKnowledgeAgentRunV1({
    run: pending,
    input: { task: 'lookup' },
    now: () => 2,
    executeStep: ({ lastToolResult }) =>
      lastToolResult
        ? { kind: 'complete', result: { answer: 'done' } }
        : {
            kind: 'tool',
            call: {
              type: 'tool_call',
              callId: 'call-1',
              tool: 'search',
              args: { q: 'knolo' },
            },
          },
    executeTool: (call) => ({
      type: 'tool_result',
      callId: call.callId,
      tool: call.tool,
      ok: true,
      output: 'hit',
    }),
  });
  assert.equal(executed.status, 'completed');
  assert.equal(
    executed.run.events.some((event) => event.kind.startsWith('run.tool_')),
    false
  );
  const replay = startKnowledgeRunV1(initialRun(), 2);
  assert.deepEqual(serializeKnowledgeRunV1(replay), before);
});

test('recording enabled writes call and result events and verifies', async () => {
  const events = [];
  const executed = await executeKnowledgeAgentRunV1({
    run: initialRun(),
    input: { task: 'lookup' },
    now: (() => {
      let clock = 10;
      return () => clock++;
    })(),
    recordToolCalls: true,
    onToolEvent: (event) => {
      events.push(event.phase);
    },
    executeStep: ({ lastToolResult }) =>
      lastToolResult
        ? { kind: 'complete', result: { answer: 'done' } }
        : {
            kind: 'tool',
            call: {
              type: 'tool_call',
              callId: 'call-1',
              tool: 'search',
              args: { q: 'knolo' },
            },
          },
    executeTool: (call) => ({
      type: 'tool_result',
      callId: call.callId,
      tool: call.tool,
      ok: true,
      output: 'hit',
    }),
  });
  assert.equal(executed.status, 'completed');
  assert.deepEqual(
    executed.run.events.map((event) => event.kind),
    ['run.started', 'run.tool_called', 'run.tool_completed', 'run.completed']
  );
  assert.equal(executed.run.events[1].payload.tool, 'search');
  assert.equal(
    executed.run.events[1].payload.inputDigest,
    knowledgeRunToolValueDigestV1({ q: 'knolo' })
  );
  assert.equal(
    JSON.stringify(executed.run.events[1].payload).includes('knolo'),
    false
  );
  verifyKnowledgeRunV1(executed.run);
  assert.deepEqual(events, ['call', 'result']);
});

test('a failed tool result is recorded and a persist failure does not execute the tool', async () => {
  const failed = await executeKnowledgeAgentRunV1({
    run: initialRun(),
    input: { task: 'lookup' },
    now: (() => {
      let clock = 10;
      return () => clock++;
    })(),
    recordToolCalls: true,
    executeStep: ({ lastToolResult }) =>
      lastToolResult
        ? { kind: 'complete', result: { answer: 'stopped' } }
        : {
            kind: 'tool',
            call: {
              type: 'tool_call',
              callId: 'call-1',
              tool: 'search',
              args: { q: 'knolo' },
            },
          },
    executeTool: (call) => ({
      type: 'tool_result',
      callId: call.callId,
      tool: call.tool,
      ok: false,
      error: { message: 'nope', code: 'denied' },
    }),
  });
  assert.equal(
    failed.run.events.some(
      (event) =>
        event.kind === 'run.tool_completed' && event.payload.status === 'error'
    ),
    true
  );

  let executed = false;
  const persistFail = await executeKnowledgeAgentRunV1({
    run: initialRun(),
    input: { task: 'lookup' },
    now: (() => {
      let clock = 10;
      return () => clock++;
    })(),
    recordToolCalls: true,
    persist: (run) => {
      if (run.events.at(-1)?.kind === 'run.tool_called') {
        throw new Error('persist failed');
      }
    },
    executeStep: () => ({
      kind: 'tool',
      call: {
        type: 'tool_call',
        callId: 'call-1',
        tool: 'search',
        args: { q: 'knolo' },
      },
    }),
    executeTool: () => {
      executed = true;
      return {
        type: 'tool_result',
        callId: 'call-1',
        tool: 'search',
        ok: true,
      };
    },
  });
  assert.equal(executed, false);
  assert.equal(persistFail.status, 'failed');
});

test('duplicate call ids, unmatched results, and tool events after completion are rejected', () => {
  const started = startKnowledgeRunV1(initialRun(), 2);
  const digest = knowledgeRunToolValueDigestV1({ q: 'knolo' });
  const called = recordKnowledgeRunToolCallV1(
    started,
    { callId: 'call-1', tool: 'search', inputDigest: digest },
    3
  );
  assert.throws(
    () =>
      recordKnowledgeRunToolCallV1(
        called,
        { callId: 'call-1', tool: 'search', inputDigest: digest },
        4
      ),
    /duplicated/
  );
  assert.throws(
    () =>
      recordKnowledgeRunToolResultV1(
        started,
        { callId: 'call-1', outputDigest: digest, status: 'ok' },
        4
      ),
    /matching call/
  );
  const completed = completeKnowledgeRunV1(
    recordKnowledgeRunToolResultV1(
      called,
      { callId: 'call-1', outputDigest: digest, status: 'ok' },
      4
    ),
    { answer: 'done' },
    5
  );
  assert.throws(
    () =>
      recordKnowledgeRunToolCallV1(
        completed,
        { callId: 'call-2', tool: 'search', inputDigest: digest },
        6
      ),
    /transition/
  );
});

test('checkpoint and resume work with tool events present', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'knolo-v5-tool-run-'));
  const path = join(directory, 'run.v5');
  try {
    const store = DurableKnowledgeRunStoreV5.open(path, initialRun());
    let clock = 10;
    const first = await executeKnowledgeAgentRunV1({
      run: store.snapshot(),
      input: { task: 'lookup' },
      now: () => clock++,
      persist: (next) => store.update(next),
      recordToolCalls: true,
      executeStep: ({ lastToolResult, state }) =>
        lastToolResult
          ? {
              kind: 'checkpoint',
              state: { ...state, found: lastToolResult.output },
            }
          : {
              kind: 'tool',
              call: {
                type: 'tool_call',
                callId: 'call-1',
                tool: 'search',
                args: { q: 'knolo' },
              },
            },
      executeTool: (call) => ({
        type: 'tool_result',
        callId: call.callId,
        tool: call.tool,
        ok: true,
        output: 'hit',
      }),
    });
    assert.equal(first.status, 'paused');
    verifyKnowledgeRunV1(store.snapshot());
    store.close();
    const reopened = DurableKnowledgeRunStoreV5.open(path);
    const second = await executeKnowledgeAgentRunV1({
      run: reopened.snapshot(),
      input: { task: 'lookup' },
      now: () => clock++,
      persist: (next) => reopened.update(next),
      recordToolCalls: true,
      executeStep: ({ state }) => ({
        kind: 'complete',
        result: { ...state, answer: 'done' },
      }),
    });
    assert.equal(second.status, 'completed');
    assert.equal(second.run.checkpoint.state.found, 'hit');
    verifyKnowledgeRunV1(second.run);
    reopened.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('manual checkpoint after tool events resumes', () => {
  const started = startKnowledgeRunV1(initialRun(), 2);
  const digest = knowledgeRunToolValueDigestV1({ q: 'knolo' });
  const called = recordKnowledgeRunToolCallV1(
    started,
    { callId: 'call-1', tool: 'search', inputDigest: digest },
    3
  );
  const finished = recordKnowledgeRunToolResultV1(
    called,
    { callId: 'call-1', outputDigest: digest, status: 'ok' },
    4
  );
  const paused = checkpointKnowledgeRunV1(finished, { cursor: 1 }, 5);
  const resumed = resumeKnowledgeRunV1(paused, 6);
  verifyKnowledgeRunV1(resumed);
  assert.equal(resumed.status, 'running');
});
