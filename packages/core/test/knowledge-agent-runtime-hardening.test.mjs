import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  executeKnowledgeAgentRunV1,
} from '../dist/index.js';

function makeRun(input = { task: 'lookup', nested: { flag: true } }) {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('agent runtime hardening'),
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

test('executeKnowledgeAgentRunV1 snapshots input once before inputRoot check (anti-TOCTOU)', async () => {
  const run = makeRun({ task: 'safe' });
  let reads = 0;
  const toctouInput = {};
  Object.defineProperty(toctouInput, 'task', {
    enumerable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'safe' : 'tampered';
    },
  });

  let seenInput = null;
  const res = await executeKnowledgeAgentRunV1({
    run,
    input: toctouInput,
    now: () => 10,
    executeStep: ({ input }) => {
      seenInput = input;
      return { kind: 'complete', result: { seen: input.task } };
    },
  });

  assert.equal(res.status, 'completed');
  assert.equal(reads, 1);
  assert.deepEqual(seenInput, { task: 'safe' });
});

test('executeKnowledgeAgentRunV1 isolates state, toolCall, and lastToolResult from step/tool mutations', async () => {
  const run = makeRun({ task: 'isolate' });
  let stepIndex = 0;
  let secondStepState = null;

  const res = await executeKnowledgeAgentRunV1({
    run,
    input: { task: 'isolate' },
    now: () => 10,
    executeStep: (ctx) => {
      stepIndex += 1;
      if (stepIndex === 1) {
        ctx.state.injected = 'bad';
        return {
          kind: 'tool',
          call: {
            type: 'tool_call',
            callId: 'c1',
            tool: 'search',
            args: { q: 'original' },
          },
        };
      }
      secondStepState = { ...ctx.state };
      ctx.lastToolResult.tool = 'mutated_tool';
      ctx.lastToolResult.ok = false;
      return { kind: 'complete' };
    },
    executeTool: (call) => {
      call.callId = 'tampered_call_id';
      call.tool = 'tampered_tool';
      call.args.q = 'tampered_arg';
      return {
        type: 'tool_result',
        callId: 'c1',
        tool: 'search',
        ok: true,
        result: { hits: ['h1'] },
      };
    },
  });

  assert.equal(res.status, 'completed');
  assert.deepEqual(secondStepState, {});
  assert.deepEqual(res.toolCalls[0], {
    type: 'tool_call',
    callId: 'c1',
    tool: 'search',
    args: { q: 'original' },
  });
  assert.equal(res.toolResults[0].tool, 'search');
  assert.equal(res.toolResults[0].ok, true);
});

test('executeKnowledgeAgentRunV1 reads agent.toolPolicy.tools elements once and rejects length mutation', async () => {
  const run = makeRun({ task: 'policy' });
  let elementReads = 0;
  const tools = ['search'];
  Object.defineProperty(tools, 0, {
    enumerable: true,
    configurable: true,
    get() {
      elementReads += 1;
      return elementReads <= 2 ? 'search' : 'exec_shell';
    },
  });

  const agent = {
    id: 'universal-agent',
    version: 1,
    systemPrompt: ['Allowed tools only.'],
    retrievalDefaults: { namespace: ['default'] },
    toolPolicy: { mode: 'allow', tools },
  };

  let executed = false;
  const res = await executeKnowledgeAgentRunV1({
    run,
    input: { task: 'policy' },
    agent,
    now: () => 10,
    executeStep: () => ({
      kind: 'tool',
      call: { type: 'tool_call', callId: 'c1', tool: 'exec_shell', args: {} },
    }),
    executeTool: () => {
      executed = true;
      return {
        type: 'tool_result',
        callId: 'c1',
        tool: 'exec_shell',
        ok: true,
      };
    },
  });

  assert.equal(elementReads, 1);
  assert.equal(executed, false);
  assert.equal(res.status, 'failed');

  // Length mutation mid-iteration on toolPolicy.tools must fail closed.
  const target = ['search', 'lookup'];
  let readIdx = 0;
  const mutatingTools = new Proxy(target, {
    get(t, prop, receiver) {
      if (prop === '0') {
        readIdx += 1;
        if (readIdx === 1) t.push('extra');
      }
      return Reflect.get(t, prop, receiver);
    },
  });

  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1({
        run,
        input: { task: 'policy' },
        agent: {
          ...agent,
          toolPolicy: { mode: 'allow', tools: mutatingTools },
        },
        now: () => 10,
        executeStep: () => ({ kind: 'complete' }),
      }),
    /toolPolicy.tools/
  );
});

test('executeKnowledgeAgentRunV1 rejects spoofed/detached Uint8Array, sparse arrays, bigint/symbol, non-plain objects, cycles, and excessive depth in input', async () => {
  const run = makeRun({ task: 'bytes' });
  const callWithInput = (badInput) =>
    executeKnowledgeAgentRunV1({
      run,
      input: badInput,
      now: () => 10,
      executeStep: () => ({ kind: 'complete' }),
    });

  // Spoofed Uint8Array
  await assert.rejects(
    () => callWithInput({ blob: Object.create(Uint8Array.prototype) }),
    /V5 agent execution state/
  );

  // Detached Uint8Array (Node 20+ compatible via structuredClone transfer)
  const ab = new ArrayBuffer(4);
  const view = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  await assert.rejects(
    () => callWithInput({ blob: view }),
    /V5 agent execution state/
  );

  // Sparse array
  const sparse = [1, , 3];
  await assert.rejects(
    () => callWithInput({ items: sparse }),
    /V5 agent execution state/
  );

  // BigInt & Symbol
  await assert.rejects(
    () => callWithInput({ count: 1n }),
    /V5 agent execution state/
  );
  await assert.rejects(
    () => callWithInput({ tag: Symbol('x') }),
    /V5 agent execution state/
  );

  // Non-plain object (Date)
  await assert.rejects(
    () => callWithInput({ when: new Date(0) }),
    /V5 agent execution state/
  );

  // Cycle
  const cyclic = { a: 1 };
  cyclic.self = cyclic;
  await assert.rejects(() => callWithInput(cyclic), /V5 agent execution state/);

  // Excessive depth (> 64)
  let deep = { leaf: 1 };
  for (let i = 0; i < 70; i += 1) deep = { next: deep };
  await assert.rejects(() => callWithInput(deep), /V5 agent execution state/);
});

test('executeKnowledgeAgentRunV1 fails closed on revoked Proxy options, agent, and step', async () => {
  const run = makeRun({ task: 'proxy' });
  const revOpts = Proxy.revocable({}, {});
  revOpts.revoke();
  await assert.rejects(
    () => executeKnowledgeAgentRunV1(revOpts.proxy),
    /executeStep/
  );

  const revAgent = Proxy.revocable({}, {});
  revAgent.revoke();
  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1({
        run,
        input: { task: 'proxy' },
        agent: revAgent.proxy,
        now: () => 10,
        executeStep: () => ({ kind: 'complete' }),
      }),
    /agent/
  );

  const revStep = Proxy.revocable({ kind: 'complete' }, {});
  revStep.revoke();
  const res = await executeKnowledgeAgentRunV1({
    run,
    input: { task: 'proxy' },
    now: () => 10,
    executeStep: () => revStep.proxy,
  });
  assert.equal(res.status, 'failed');
});

test('V5 agent runtime rejects fabricated or invalid array lengths without O(length) allocation (input and toolPolicy.tools)', async () => {
  const run = makeRun({ task: 'len' });
  const lengthProxy = (len) =>
    new Proxy([], {
      get(t, prop, receiver) {
        if (prop === 'length') return len;
        return Reflect.get(t, prop, receiver);
      },
    });
  const badLengths = [-1, 1.5, 2 ** 32, '0', 'evil', NaN, Symbol('len')];
  for (const len of badLengths) {
    await assert.rejects(
      () =>
        executeKnowledgeAgentRunV1({
          run,
          input: { list: lengthProxy(len) },
          now: () => 10,
          executeStep: () => ({ kind: 'complete' }),
        }),
      /V5 agent execution state/
    );
  }
  // Huge sparse array must fail fast at index 0 instead of allocating.
  await assert.rejects(
    () =>
      executeKnowledgeAgentRunV1({
        run,
        input: { list: new Array(1e8) },
        now: () => 10,
        executeStep: () => ({ kind: 'complete' }),
      }),
    /V5 agent execution state/
  );

  const policyRun = makeRun({ task: 'policy' });
  for (const len of [-1, '0', 1.5, 2 ** 32, Symbol('len')]) {
    const tools = new Proxy(['exec_shell'], {
      get(t, prop, receiver) {
        if (prop === 'length') return len;
        return Reflect.get(t, prop, receiver);
      },
    });
    let executed = false;
    await assert.rejects(
      () =>
        executeKnowledgeAgentRunV1({
          run: policyRun,
          input: { task: 'policy' },
          agent: {
            id: 'universal-agent',
            version: 1,
            systemPrompt: ['Allowed tools only.'],
            retrievalDefaults: { namespace: ['default'] },
            toolPolicy: { mode: 'deny', tools },
          },
          now: () => 10,
          executeStep: () => {
            executed = true;
            return { kind: 'complete' };
          },
        }),
      /toolPolicy.tools/
    );
    assert.equal(executed, false);
  }
});
