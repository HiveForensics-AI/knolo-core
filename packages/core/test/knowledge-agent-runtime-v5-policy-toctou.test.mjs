import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkpointKnowledgeRunV1,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  executeKnowledgeAgentRunV1,
  resumeKnowledgeRunV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunV1,
} from '../dist/index.js';

function makeRun(input = { task: 'lookup' }) {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('agent runtime policy toctou'),
        meta: {},
      },
    ],
  });
  return createKnowledgeRunV1({
    agentId: 'universal-agent',
    imageStateRoot: image.stateRoot,
    input,
    createdAt: 1,
  });
}

test('executeKnowledgeAgentRunV1 enforces plain-object agent/toolPolicy and preserves non-enumerable own toolPolicy', async () => {
  const nonPlainAgents = [
    new Date(),
    new Map(),
    Object.create({
      id: 'universal-agent',
      toolPolicy: { mode: 'allow', tools: ['search'] },
    }),
  ];
  for (const badAgent of nonPlainAgents) {
    await assert.rejects(
      () =>
        executeKnowledgeAgentRunV1({
          run: makeRun(),
          input: { task: 'lookup' },
          agent: badAgent,
          now: () => 5,
          executeStep: () => ({ kind: 'complete' }),
        }),
      /AgentDefinitionV1/i
    );
  }

  const nonPlainPolicies = [
    new Date(),
    new Map(),
    Object.create({ mode: 'allow', tools: ['search'] }),
  ];
  for (const badPolicy of nonPlainPolicies) {
    await assert.rejects(
      () =>
        executeKnowledgeAgentRunV1({
          run: makeRun(),
          input: { task: 'lookup' },
          agent: { id: 'universal-agent', toolPolicy: badPolicy },
          now: () => 5,
          executeStep: () => ({ kind: 'complete' }),
        }),
      /toolPolicy/i
    );
  }

  // Non-enumerable own toolPolicy MUST still be enforced (closes DENY -> ALLOW-ALL bypass).
  const agentWithHiddenDeny = {
    id: 'universal-agent',
    version: 1,
    systemPrompt: ['Restrict dangerous tools.'],
    retrievalDefaults: { namespace: ['default'] },
  };
  Object.defineProperty(agentWithHiddenDeny, 'toolPolicy', {
    value: { mode: 'deny', tools: ['exec_shell'] },
    enumerable: false,
    configurable: true,
  });

  let toolExecuted = false;
  const denied = await executeKnowledgeAgentRunV1({
    run: makeRun(),
    input: { task: 'lookup' },
    agent: agentWithHiddenDeny,
    now: () => 10,
    executeStep: () => ({
      kind: 'tool',
      call: {
        type: 'tool_call',
        callId: 'c1',
        tool: 'exec_shell',
        args: { cmd: 'id' },
      },
    }),
    executeTool: () => {
      toolExecuted = true;
      return {
        type: 'tool_result',
        callId: 'c1',
        tool: 'exec_shell',
        ok: true,
      };
    },
  });
  assert.equal(toolExecuted, false);
  assert.equal(denied.status, 'failed');
  assert.match(denied.run.events.at(-1).payload.error, /does not allow/i);

  // Non-enumerable invalid toolPolicy must also fail closed.
  const agentWithHiddenInvalid = { id: 'universal-agent' };
  Object.defineProperty(agentWithHiddenInvalid, 'toolPolicy', {
    value: { mode: 'invalid', tools: ['search'] },
    enumerable: false,
  });
  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1({
        run: makeRun(),
        input: { task: 'lookup' },
        agent: agentWithHiddenInvalid,
        now: () => 10,
        executeStep: () => ({ kind: 'complete' }),
      }),
    /toolPolicy/i
  );
});

test('executeKnowledgeAgentRunV1 preserves non-enumerable tool result error and snapshots nested error', async () => {
  // ok: true with a non-enumerable own error must fail validation instead of stripping error.
  const badOkResult = await executeKnowledgeAgentRunV1({
    run: makeRun(),
    input: { task: 'lookup' },
    now: () => 10,
    executeStep: () => ({
      kind: 'tool',
      call: { type: 'tool_call', callId: 'c1', tool: 'search', args: {} },
    }),
    executeTool: (call) => {
      const res = {
        type: 'tool_result',
        callId: call.callId,
        tool: call.tool,
        ok: true,
      };
      Object.defineProperty(res, 'error', {
        value: { message: 'hidden failure' },
        enumerable: false,
      });
      return res;
    },
  });
  assert.equal(badOkResult.status, 'failed');
  assert.match(
    badOkResult.run.events.at(-1).payload.error,
    /invalid or mismatched tool result/i
  );

  // ok: false with non-enumerable error and TOCTOU getter on error.message is preserved & read once.
  let messageReads = 0;
  const errObj = { code: 'E_FAIL', details: { nested: 'original' } };
  Object.defineProperty(errObj, 'message', {
    enumerable: true,
    get() {
      messageReads += 1;
      return messageReads === 1 ? 'captured error' : '';
    },
  });

  let seenError = null;
  const failedToolRun = await executeKnowledgeAgentRunV1({
    run: makeRun(),
    input: { task: 'lookup' },
    now: () => 10,
    executeStep: ({ lastToolResult }) => {
      if (!lastToolResult) {
        return {
          kind: 'tool',
          call: { type: 'tool_call', callId: 'c1', tool: 'search', args: {} },
        };
      }
      seenError = lastToolResult.error;
      // Mutate step-observed error to verify recorded toolResults are isolated.
      lastToolResult.error.message = 'mutated-in-step';
      lastToolResult.error.details.nested = 'mutated';
      return { kind: 'complete', result: { handled: true } };
    },
    executeTool: (call) => {
      const res = {
        type: 'tool_result',
        callId: call.callId,
        tool: call.tool,
        ok: false,
      };
      Object.defineProperty(res, 'error', {
        value: errObj,
        enumerable: false,
      });
      return res;
    },
  });
  assert.equal(failedToolRun.status, 'completed');
  assert.equal(messageReads, 1);
  assert.equal(seenError.code, 'E_FAIL');
  assert.equal(failedToolRun.toolResults[0].error.message, 'captured error');
  assert.equal(failedToolRun.toolResults[0].error.details.nested, 'original');
});

test('executeKnowledgeAgentRunV1 snapshots rawInput once before inputRoot verification and rejects sparse, detached, and over-deep inputs', async () => {
  // Getter TOCTOU on rawInput must be read once before knowledgeRunInputRootV1.
  let taskReads = 0;
  const toctouInput = {};
  Object.defineProperty(toctouInput, 'task', {
    enumerable: true,
    get() {
      taskReads += 1;
      return taskReads === 1 ? 'lookup' : 'injected-unverified';
    },
  });

  let observedTask = null;
  const ok = await executeKnowledgeAgentRunV1({
    run: makeRun({ task: 'lookup' }),
    input: toctouInput,
    now: () => 10,
    executeStep: ({ input }) => {
      observedTask = input.task;
      return { kind: 'complete', result: { task: input.task } };
    },
  });
  assert.equal(ok.status, 'completed');
  assert.equal(taskReads, 1);
  assert.equal(observedTask, 'lookup');

  // Sparse array (including huge sparse array) must fail closed without OOM.
  const sparse = [1];
  sparse.length = 2;
  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1({
        run: makeRun({ task: 'lookup' }),
        input: { list: sparse },
        executeStep: () => ({ kind: 'complete' }),
      }),
    /Malformed V5 run input/i
  );
  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1({
        run: makeRun({ task: 'lookup' }),
        input: { list: new Array(1_000_000_000) },
        executeStep: () => ({ kind: 'complete' }),
      }),
    /Malformed V5 run input/i
  );

  // Detached Uint8Array inside input must fail closed.
  const detached = new Uint8Array([1, 2, 3]);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1({
        run: makeRun({ task: 'lookup' }),
        input: { blob: detached },
        executeStep: () => ({ kind: 'complete' }),
      }),
    /Malformed V5 run input/i
  );

  // Over-deep / cyclic input must fail closed without RangeError stack overflow.
  const cyclic = { task: 'lookup' };
  cyclic.self = cyclic;
  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1({
        run: makeRun({ task: 'lookup' }),
        input: cyclic,
        executeStep: () => ({ kind: 'complete' }),
      }),
    /Malformed V5 run input/i
  );
});

test('executeKnowledgeAgentRunV1 clones initialRun, step run/lastToolResult, and executeTool call/args while keeping state mutable', async () => {
  const started = startKnowledgeRunV1(makeRun(), 2);
  const paused = checkpointKnowledgeRunV1(started, { count: 1 }, 3);
  const running = resumeKnowledgeRunV1(paused, 4);
  const originalEventCount = running.events.length;

  const result = await executeKnowledgeAgentRunV1({
    run: running,
    input: { task: 'lookup' },
    now: () => 10,
    executeStep: ({ run, state, lastToolResult }) => {
      // Mutate step-received run aggressively; runtime must stay unaffected.
      run.status = 'completed';
      run.events.push({ fake: true });
      run.checkpoint.state.count = 999;

      if (!lastToolResult) {
        state.count += 1;
        return {
          kind: 'tool',
          call: {
            type: 'tool_call',
            callId: 'c1',
            tool: 'search',
            args: { q: 'original', nested: { limit: 5 } },
          },
        };
      }
      // Mutate lastToolResult; recorded toolResults must stay untouched.
      lastToolResult.ok = false;
      lastToolResult.output.items.push('mutated');
      state.count += 1;
      return { kind: 'complete', result: { finalCount: state.count } };
    },
    executeTool: (call) => {
      const callId = call.callId;
      const tool = call.tool;
      // Mutate call and call.args inside executeTool; recorded callSnapshot must stay untouched.
      call.callId = 'tampered-call-id';
      call.tool = 'tampered-tool';
      call.args.q = 'mutated-q';
      call.args.nested.limit = 9999;
      return {
        type: 'tool_result',
        callId,
        tool,
        ok: true,
        output: { items: ['hit-1'] },
      };
    },
  });

  assert.equal(result.status, 'completed');
  verifyKnowledgeRunV1(result.run);
  // Caller's initialRun was untouched.
  assert.equal(running.status, 'running');
  assert.equal(running.events.length, originalEventCount);
  assert.equal(running.checkpoint.state.count, 1);
  // Recorded toolCall and args were untouched by executeTool mutation.
  assert.equal(result.toolCalls[0].callId, 'c1');
  assert.equal(result.toolCalls[0].tool, 'search');
  assert.equal(result.toolCalls[0].args.q, 'original');
  assert.equal(result.toolCalls[0].args.nested.limit, 5);
  // Recorded toolResult was untouched by executeStep mutation.
  assert.equal(result.toolResults[0].ok, true);
  assert.deepEqual(result.toolResults[0].output.items, ['hit-1']);
  // Mutable state preserved across steps.
  assert.equal(result.run.events.at(-1).payload.finalCount, 3);
});

function withSpyGetter(target, counter, key = 'task') {
  Object.defineProperty(target, key, {
    enumerable: true,
    configurable: true,
    get() {
      counter.reads += 1;
      throw new Error(`unexpected getter read for ${key}`);
    },
  });
  return target;
}

function makeBrandedRejectCases() {
  const strip = (obj) => Object.setPrototypeOf(obj, null);
  const rejectedPromise = strip(Promise.reject(new Error('rejected-brand')));
  return [
    ['null-proto Error', strip(new Error('boom'))],
    ['null-proto Date', strip(new Date(1))],
    ['null-proto Map', strip(new Map())],
    ['null-proto Set', strip(new Set())],
    ['null-proto WeakMap', strip(new WeakMap())],
    ['null-proto WeakSet', strip(new WeakSet())],
    ['null-proto resolved Promise', strip(Promise.resolve('ok'))],
    ['null-proto rejected Promise', rejectedPromise],
    ['null-proto WeakRef', strip(new WeakRef({}))],
    [
      'null-proto FinalizationRegistry',
      strip(new FinalizationRegistry(() => {})),
    ],
    ['WeakRef.prototype', WeakRef.prototype],
    ['FinalizationRegistry.prototype', FinalizationRegistry.prototype],
    ['null-proto RegExp', strip(/abc/)],
    ['null-proto ArrayBuffer', strip(new ArrayBuffer(4))],
    ['null-proto boxed Boolean', strip(new Boolean(true))],
    ['null-proto boxed Number', strip(new Number(1))],
    ['null-proto boxed String', strip(new String('a'))],
    ['null-proto boxed BigInt', strip(Object(1n))],
    ['null-proto boxed Symbol', strip(Object(Symbol('s')))],
    ['Object.create(Error.prototype)', Object.create(Error.prototype)],
    ['Error.prototype', Error.prototype],
  ];
}

test('executeKnowledgeAgentRunV1 rejects prototype-stripped built-in brands and own Symbol.toStringTag without structuredClone or getter reads', async () => {
  const originalStructuredClone = globalThis.structuredClone;
  let cloneCalls = 0;
  globalThis.structuredClone = () => {
    cloneCalls += 1;
    throw new Error('structuredClone must not be called');
  };

  try {
    const run = makeRun({ task: 'lookup' });
    for (const [label, candidate] of makeBrandedRejectCases()) {
      const counter = { reads: 0 };
      if (candidate !== Error.prototype) {
        withSpyGetter(candidate, counter);
      }
      await assert.rejects(
        () =>
          executeKnowledgeAgentRunV1({
            run,
            input: candidate,
            executeStep: () => ({ kind: 'complete' }),
          }),
        /Malformed V5 run input/i,
        `${label} as input must be rejected`
      );
      assert.equal(counter.reads, 0, `${label} must not trigger getter reads`);

      await assert.rejects(
        () =>
          executeKnowledgeAgentRunV1({
            run,
            input: { nested: candidate },
            executeStep: () => ({ kind: 'complete' }),
          }),
        /Malformed V5 run input/i,
        `${label} nested in input must be rejected`
      );
      assert.equal(
        counter.reads,
        0,
        `${label} nested in input must not trigger getter reads`
      );
    }

    // Prototype-stripped Error must also be rejected as agent, toolPolicy, and run before snapshotting.
    const errAgent = Object.setPrototypeOf(new Error('agent-err'), null);
    const agentCounter = { reads: 0 };
    withSpyGetter(errAgent, agentCounter, 'id');
    await assert.rejects(
      () =>
        executeKnowledgeAgentRunV1({
          run,
          input: { task: 'lookup' },
          agent: errAgent,
          executeStep: () => ({ kind: 'complete' }),
        }),
      /AgentDefinitionV1/i
    );
    assert.equal(agentCounter.reads, 0);

    const errPolicy = Object.setPrototypeOf(new Error('policy-err'), null);
    const policyCounter = { reads: 0 };
    withSpyGetter(errPolicy, policyCounter, 'mode');
    await assert.rejects(
      () =>
        executeKnowledgeAgentRunV1({
          run,
          input: { task: 'lookup' },
          agent: { id: 'universal-agent', toolPolicy: errPolicy },
          executeStep: () => ({ kind: 'complete' }),
        }),
      /toolPolicy/i
    );
    assert.equal(policyCounter.reads, 0);

    const errRun = Object.setPrototypeOf(new Error('run-err'), null);
    const runCounter = { reads: 0 };
    withSpyGetter(errRun, runCounter, 'version');
    await assert.rejects(
      () =>
        executeKnowledgeAgentRunV1({
          run: errRun,
          input: { task: 'lookup' },
          executeStep: () => ({ kind: 'complete' }),
        }),
      /Malformed V5 durable run/i
    );
    assert.equal(runCounter.reads, 0);

    // Own Symbol.toStringTag with a throwing getter must be rejected without invoking the getter.
    let tagCalls = 0;
    const tagCounter = { reads: 0 };
    const tagged = Object.create(null);
    Object.defineProperty(tagged, Symbol.toStringTag, {
      enumerable: false,
      configurable: true,
      get() {
        tagCalls += 1;
        throw new Error('Symbol.toStringTag getter must not run');
      },
    });
    withSpyGetter(tagged, tagCounter);
    await assert.rejects(
      () =>
        executeKnowledgeAgentRunV1({
          run,
          input: tagged,
          executeStep: () => ({ kind: 'complete' }),
        }),
      /Malformed V5 run input/i
    );
    assert.equal(tagCalls, 0);
    assert.equal(tagCounter.reads, 0);

    // Legitimate Object.create(null) records remain accepted.
    const nullInput = Object.create(null);
    nullInput.task = 'lookup';
    const nullNested = Object.create(null);
    nullNested.k = 'v';
    nullInput.meta = nullNested;

    const nullPolicy = Object.create(null);
    nullPolicy.mode = 'allow';
    nullPolicy.tools = ['search'];
    const nullAgent = Object.create(null);
    nullAgent.id = 'universal-agent';
    nullAgent.toolPolicy = nullPolicy;

    const ok = await executeKnowledgeAgentRunV1({
      run: makeRun(nullInput),
      input: nullInput,
      agent: nullAgent,
      now: () => 10,
      executeStep: ({ input }) => ({
        kind: 'complete',
        result: { task: input.task, metaKey: input.meta.k },
      }),
    });
    assert.equal(ok.status, 'completed');
    assert.equal(ok.run.events.at(-1).payload.task, 'lookup');
    assert.equal(ok.run.events.at(-1).payload.metaKey, 'v');

    assert.equal(cloneCalls, 0);
  } finally {
    globalThis.structuredClone = originalStructuredClone;
  }
});

test('executeKnowledgeAgentRunV1 rejects prototype-stripped Error and built-in brands when Error.isError is absent (Node 20/22 sim)', async () => {
  const errorIsErrorDesc = Object.getOwnPropertyDescriptor(Error, 'isError');
  const originalStructuredClone = globalThis.structuredClone;
  let cloneCalls = 0;
  globalThis.structuredClone = () => {
    cloneCalls += 1;
    throw new Error('structuredClone must not be called');
  };

  try {
    if (errorIsErrorDesc) {
      delete Error.isError;
    }
    assert.equal(Error.isError, undefined);
    const mod = await import('../dist/index.js?no-is-error=1');
    const run = makeRun({ task: 'lookup' });

    for (const [label, candidate] of makeBrandedRejectCases()) {
      const counter = { reads: 0 };
      if (candidate !== Error.prototype) {
        withSpyGetter(candidate, counter);
      }
      await assert.rejects(
        () =>
          mod.executeKnowledgeAgentRunV1({
            run,
            input: candidate,
            executeStep: () => ({ kind: 'complete' }),
          }),
        /Malformed V5 run input/i,
        `${label} must be rejected without Error.isError`
      );
      assert.equal(
        counter.reads,
        0,
        `${label} must not trigger getter reads without Error.isError`
      );
    }

    const nullInput = Object.create(null);
    nullInput.task = 'lookup';
    const ok = await mod.executeKnowledgeAgentRunV1({
      run: makeRun(nullInput),
      input: nullInput,
      now: () => 10,
      executeStep: ({ input }) => ({
        kind: 'complete',
        result: { task: input.task },
      }),
    });
    assert.equal(ok.status, 'completed');
    assert.equal(cloneCalls, 0);
  } finally {
    globalThis.structuredClone = originalStructuredClone;
    if (errorIsErrorDesc) {
      Object.defineProperty(Error, 'isError', errorIsErrorDesc);
    }
  }
});
