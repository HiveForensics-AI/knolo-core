import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  checkpointKnowledgeRunV1,
  completeKnowledgeRunV1,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  deserializeKnowledgeRunV1,
  executeKnowledgeAgentRunV1,
  isToolResultV1,
  knowledgeRunToolValueDigestV1,
  recordKnowledgeRunToolCallV1,
  recordKnowledgeRunToolResultV1,
  resumeKnowledgeRunV1,
  serializeKnowledgeRunV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunAuthorityV5,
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

const conformance = JSON.parse(
  readFileSync(
    new URL(
      '../../../conformance/v5/run-tool-events-v1.fixture.json',
      import.meta.url
    ),
    'utf8'
  )
);

function counter() {
  let clock = 10;
  return () => clock++;
}

function executeOneCall(options) {
  return executeKnowledgeAgentRunV1({
    run: initialRun(),
    input: { task: 'lookup' },
    now: counter(),
    recordToolCalls: true,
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
    ...options,
  });
}

const toolResult = (fields) => ({
  type: 'tool_result',
  callId: 'call-1',
  tool: 'search',
  ...fields,
});

for (const mode of ['unrecorded', 'recorded']) {
  test(`${mode} runs match the frozen conformance bytes and root`, async () => {
    const expected = conformance[mode];
    let next = 0;
    const executed = await executeKnowledgeAgentRunV1({
      run: createKnowledgeRunV1({
        agentId: conformance.agentId,
        imageStateRoot: conformance.imageStateRoot,
        input: conformance.input,
        createdAt: conformance.createdAt,
      }),
      input: conformance.input,
      now: counter(),
      ...(mode === 'recorded' ? { recordToolCalls: true } : {}),
      executeStep: () =>
        next < conformance.calls.length
          ? {
              kind: 'tool',
              call: { type: 'tool_call', ...conformance.calls[next++] },
            }
          : { kind: 'complete', result: conformance.completion },
      executeTool: (call) => ({
        type: 'tool_result',
        callId: call.callId,
        tool: call.tool,
        ...conformance.results[next - 1],
      }),
    });
    assert.deepEqual(
      executed.run.events.map((event) => event.kind),
      expected.kinds
    );
    assert.equal(executed.run.runRoot, expected.runRoot);
    const bytes = Buffer.from(serializeKnowledgeRunV1(executed.run));
    assert.equal(bytes.toString('base64'), expected.bytesBase64);
    const frozen = new Uint8Array(Buffer.from(expected.bytesBase64, 'base64'));
    assert.equal(deserializeKnowledgeRunV1(frozen).runRoot, expected.runRoot);
  });
}

for (const [name, fields] of [
  ['a fractional output', { ok: true, output: { score: 0.87 } }],
  ['an undefined output field', { ok: true, output: { next: undefined } }],
  ['half an emoji in the output', { ok: true, output: '\ud83c' }],
  [
    'fractional error details',
    { ok: false, error: { message: 'slow', details: { seconds: 1.5 } } },
  ],
  [
    'half an emoji in the error code',
    { ok: false, error: { message: 'bad', code: '\ud83c' } },
  ],
]) {
  test(`${name} still leaves a recorded failure`, async () => {
    const phases = [];
    const executed = await executeOneCall({
      onToolEvent: (event) => phases.push([event.phase, event.value.ok]),
      executeTool: () => toolResult(fields),
    });
    assert.equal(executed.status, 'failed');
    assert.deepEqual(
      executed.run.events.map((event) => event.kind),
      ['run.started', 'run.tool_called', 'run.tool_completed', 'run.failed']
    );
    assert.equal(executed.run.events[2].payload.status, 'error');
    assert.equal(executed.run.events[2].payload.errorCode, 'invalid_result');
    assert.match(executed.run.events[3].payload.error, /cannot be recorded/);
    assert.deepEqual(phases, [
      ['call', undefined],
      ['result', false],
    ]);
    verifyKnowledgeRunV1(executed.run);
  });
}

for (const [name, executeTool, code, message] of [
  [
    'a tool that throws',
    () => {
      throw new Error('boom');
    },
    'tool_threw',
    /^boom$/,
  ],
  ['an invalid result', () => null, 'invalid_result', /invalid or mismatched/],
]) {
  test(`onToolEvent receives the failure of ${name}`, async () => {
    const events = [];
    const executed = await executeOneCall({
      onToolEvent: (event) => events.push(event),
      executeTool,
    });
    assert.equal(executed.run.events[2].payload.errorCode, code);
    assert.match(executed.run.events[3].payload.error, message);
    assert.deepEqual(
      events.map((event) => event.phase),
      ['call', 'result']
    );
    assert.equal(events[1].value.ok, false);
    assert.equal(events[1].value.error.code, code);
    assert.match(events[1].value.error.message, message);
  });
}

test('a thrown error that holds half an emoji still records the result', async () => {
  const saved = [];
  await executeOneCall({
    persist: (run) => saved.push(run.events.at(-1)),
    executeTool: () => {
      throw new Error('bad \ud83c');
    },
  }).catch(() => {});
  const result = saved.find((event) => event.kind === 'run.tool_completed');
  assert.equal(result?.payload.errorCode, 'tool_threw');
});

test('onToolEvent cannot change what the tool or the next step receives', async () => {
  let ran;
  let seen;
  await executeOneCall({
    onToolEvent: (event) => {
      if (event.phase === 'call') event.value.q = '[redacted]';
      else event.value.output.hit = '[redacted]';
    },
    executeTool: (call) => {
      ran = call.args.q;
      return toolResult({ ok: true, output: { hit: 'doc-1' } });
    },
    executeStep: ({ lastToolResult }) => {
      if (!lastToolResult)
        return {
          kind: 'tool',
          call: {
            type: 'tool_call',
            callId: 'call-1',
            tool: 'search',
            args: { q: 'knolo' },
          },
        };
      seen = lastToolResult.output.hit;
      return { kind: 'complete' };
    },
  });
  assert.equal(ran, 'knolo');
  assert.equal(seen, 'doc-1');
});

test('the tool value digest covers an own __proto__ key', () => {
  assert.notEqual(
    knowledgeRunToolValueDigestV1(JSON.parse('{"__proto__":5,"q":1}')),
    knowledgeRunToolValueDigestV1({ q: 1 })
  );
});

test('run authority binds the recorded tool events', () => {
  const run = deserializeKnowledgeRunV1(
    new Uint8Array(Buffer.from(conformance.recorded.bytesBase64, 'base64'))
  );
  const envelope = {
    version: 1,
    issuer: 'host',
    subject: 'tool-agent',
    runId: run.runId,
    runRoot: run.runRoot,
    imageStateRoot: run.imageStateRoot,
    issuedAt: 1,
    expiresAt: 100,
    algorithm: 'test',
    signature: new Uint8Array([1]),
  };
  const options = {
    now: 50,
    resolveKey: () => new Uint8Array([1]),
    verifySignature: () => true,
  };
  assert.equal(
    verifyKnowledgeRunAuthorityV5(run, envelope, options).runRoot,
    run.runRoot
  );
  const changed = structuredClone(run);
  changed.events[1].payload.tool = 'other';
  assert.throws(() =>
    verifyKnowledgeRunAuthorityV5(changed, envelope, options)
  );
  assert.throws(
    () =>
      verifyKnowledgeRunAuthorityV5(
        run,
        { ...envelope, runRoot: conformance.unrecorded.runRoot },
        options
      ),
    /binding mismatch/
  );
});

test('tool args are read once for the digest, the callback and the tool', async () => {
  let reads = 0;
  let ran;
  let reported;
  const executed = await executeOneCall({
    onToolEvent: (event) => {
      if (event.phase === 'call') reported = event.value.q;
    },
    executeStep: ({ lastToolResult }) =>
      lastToolResult
        ? { kind: 'complete' }
        : {
            kind: 'tool',
            call: {
              type: 'tool_call',
              callId: 'call-1',
              tool: 'search',
              args: {
                get q() {
                  return ++reads;
                },
              },
            },
          },
    executeTool: (call) => {
      ran = call.args.q;
      return toolResult({ ok: true });
    },
  });
  assert.equal(
    executed.run.events[1].payload.inputDigest,
    knowledgeRunToolValueDigestV1({ q: 1 })
  );
  assert.deepEqual([reported, ran, reads], [1, 1, 1]);
});

test('tool output is read once for the digest, the callback and the next step', async () => {
  let reads = 0;
  let reported;
  const executed = await executeOneCall({
    onToolEvent: (event) => {
      if (event.phase === 'result') reported = event.value.output.v;
    },
    executeTool: () =>
      toolResult({
        ok: true,
        output: {
          get v() {
            if (++reads > 1) throw new Error('second read');
            return reads;
          },
        },
      }),
  });
  assert.equal(executed.status, 'completed');
  assert.equal(
    executed.run.events[2].payload.outputDigest,
    knowledgeRunToolValueDigestV1({ v: 1 })
  );
  assert.deepEqual([reported, executed.toolResults[0].output.v], [1, 1]);
});

test('an error code that becomes blank on a later read is a recorded failure', async () => {
  let reads = 0;
  const executed = await executeOneCall({
    executeTool: () =>
      toolResult({
        ok: false,
        error: {
          message: 'no',
          get code() {
            return ++reads === 1 ? 'denied' : ' ';
          },
        },
      }),
  });
  assert.equal(executed.run.events[2]?.kind, 'run.tool_completed');
  assert.equal(executed.run.events[2].payload.errorCode, 'invalid_result');
});

test('a throwing onToolEvent call records that the tool did not run', async () => {
  let ran = false;
  const phases = [];
  const executed = await executeOneCall({
    onToolEvent: (event) => {
      phases.push(event.phase);
      throw new Error('log is full');
    },
    executeTool: () => {
      ran = true;
      return toolResult({ ok: true });
    },
  });
  assert.equal(ran, false);
  assert.deepEqual(phases, ['call']);
  assert.deepEqual(
    executed.run.events.map((event) => event.kind),
    ['run.started', 'run.tool_called', 'run.tool_completed', 'run.failed']
  );
  assert.equal(executed.run.events[2].payload.errorCode, 'not_executed');
  assert.equal(executed.run.events[3].payload.error, 'log is full');
  verifyKnowledgeRunV1(executed.run);
});

test('a tool result with a throwing getter is a recorded failure', async () => {
  const executed = await executeOneCall({
    executeTool: () => ({
      ...toolResult({}),
      get ok() {
        throw new Error('getter');
      },
    }),
  });
  assert.equal(executed.run.events[2]?.kind, 'run.tool_completed');
  assert.equal(executed.run.events[2].payload.errorCode, 'invalid_result');
  assert.match(executed.run.events[3].payload.error, /getter/);
});

test('a non-enumerable error message and code are recorded and reported', async () => {
  const error = Object.defineProperties(
    {},
    { message: { value: 'not permitted' }, code: { value: 'denied' } }
  );
  let reported;
  const executed = await executeOneCall({
    onToolEvent: (event) => {
      if (event.phase === 'result') reported = event.value;
    },
    executeTool: () => toolResult({ ok: false, error }),
  });
  assert.equal(executed.status, 'completed');
  assert.equal(isToolResultV1(reported), true);
  assert.deepEqual(reported.error, {
    message: 'not permitted',
    code: 'denied',
  });
  assert.equal(executed.run.events[2].payload.errorCode, 'denied');
  assert.equal(
    executed.run.events[2].payload.outputDigest,
    knowledgeRunToolValueDigestV1(reported.error)
  );
});

function executeWithArgs(args, executeTool) {
  return executeOneCall({
    executeStep: ({ lastToolResult }) =>
      lastToolResult
        ? { kind: 'complete' }
        : {
            kind: 'tool',
            call: { type: 'tool_call', callId: 'call-1', tool: 'search', args },
          },
    executeTool,
  });
}

function bytesWithOwnIterator() {
  const bytes = new Uint8Array([1, 2]);
  bytes[Symbol.iterator] = function* () {
    yield 9;
    yield 8;
  };
  return bytes;
}

test('bytes with their own iterator are recorded, run and returned unchanged', async () => {
  let ran;
  const executed = await executeWithArgs(
    { b: bytesWithOwnIterator() },
    (call) => {
      ran = call.args.b;
      return toolResult({ ok: true, output: bytesWithOwnIterator() });
    }
  );
  const expected = new Uint8Array([1, 2]);
  assert.deepEqual(ran, expected);
  assert.deepEqual(executed.toolResults[0].output, expected);
  assert.equal(
    executed.run.events[1].payload.inputDigest,
    knowledgeRunToolValueDigestV1({ b: expected })
  );
  assert.equal(
    executed.run.events[2].payload.outputDigest,
    knowledgeRunToolValueDigestV1(expected)
  );
});

test('an array with its own map is copied by index', async () => {
  const list = [1, 2];
  list.map = () => {
    let reads = 0;
    return Object.defineProperty([0], 0, {
      enumerable: true,
      get: () => ++reads,
    });
  };
  let ran;
  const executed = await executeWithArgs({ list }, (call) => {
    ran = call.args.list;
    return toolResult({ ok: true });
  });
  assert.deepEqual(ran, [1, 2]);
  assert.equal(
    executed.run.events[1].payload.inputDigest,
    knowledgeRunToolValueDigestV1({ list: [1, 2] })
  );
  assert.throws(() => knowledgeRunToolValueDigestV1(new Array(2)));
});

for (const [name, outcome, code] of [
  [
    'returns',
    () => toolResult({ ok: true, callId: 'other' }),
    'invalid_result',
  ],
  [
    'throws',
    () => {
      throw new Error('boom');
    },
    'tool_threw',
  ],
]) {
  test(`a tool that renames its call and ${name} leaves a recorded failure`, async () => {
    const executed = await executeWithArgs({ q: 1 }, (call) => {
      call.callId = 'other';
      return outcome();
    });
    assert.equal(executed.run.events[2]?.kind, 'run.tool_completed');
    assert.equal(executed.run.events[2].payload.callId, 'call-1');
    assert.equal(executed.run.events[2].payload.errorCode, code);
  });
}

test('a tool cannot change the reported call', async () => {
  const executed = await executeWithArgs({ q: 1 }, (call) => {
    call.args.q = 2;
    return toolResult({ ok: true });
  });
  assert.deepEqual(executed.toolCalls[0].args, { q: 1 });
});
