import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertToolCallAllowed,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  executeKnowledgeAgentRunV1,
} from '../dist/index.js';

const image = createKnowledgeImageV5({
  objects: [{ kind: 'chunk', bytes: Buffer.from('alpha'), meta: {} }],
});
const run = createKnowledgeRunV1({
  agentId: 'agent',
  imageStateRoot: image.stateRoot,
  input: { task: 'lookup' },
  createdAt: 1,
});
const call = {
  type: 'tool_call',
  callId: 'call-1',
  tool: 'search',
  args: { q: 'alpha' },
};
const result = {
  type: 'tool_result',
  callId: 'call-1',
  tool: 'search',
  ok: true,
  output: 'found',
};

/** The error that the run keeps when the step or the tool answers this. */
async function failure(step, answer) {
  const done = await executeKnowledgeAgentRunV1({
    run,
    input: { task: 'lookup' },
    now: () => 5,
    executeStep: ({ lastToolResult }) =>
      lastToolResult ? { kind: 'complete' } : step,
    executeTool: () => answer,
  });
  return done.status === 'failed'
    ? done.run.events.at(-1).payload.error
    : done.status;
}

const callCases = [
  [{ type: undefined }, 'type must be "tool_call".'],
  [{ callId: undefined }, 'callId must be a string that is not blank.'],
  [{ tool: ' ' }, 'tool must be a string that is not blank.'],
  [
    { args: '{"q":"alpha"}' },
    'args must be a plain object, not a string. Parse the JSON of the model first.',
  ],
  [{ args: undefined }, 'args must be a plain object.'],
  [{ args: ['alpha'] }, 'args must be a plain object.'],
];

test('the tool gate says what is wrong with a call', () => {
  const agent = { id: 'agent' };
  const gate = 'tool call must be a valid ToolCallV1 object.';
  assertToolCallAllowed(agent, call);
  for (const [change, reason] of callCases) {
    assert.throws(() => assertToolCallAllowed(agent, { ...call, ...change }), {
      message: `${gate} ${reason}`,
    });
  }
  // The shape of an OpenAI tool call.
  const other = { id: 'x', type: 'function', function: { name: 'search' } };
  assert.throws(() => assertToolCallAllowed(agent, other), {
    message: `${gate} It must have type, callId, tool and args.`,
  });
  assert.throws(() => assertToolCallAllowed(agent, null), {
    message: `${gate} It must be a plain object.`,
  });
  const { args, ...missing } = call;
  let read = 0;
  Object.defineProperty(missing, 'type', {
    enumerable: true,
    get: () => {
      read++;
      return 'tool_call';
    },
  });
  assert.throws(() => assertToolCallAllowed(agent, missing), {
    message: `${gate} It must have type, callId, tool and args.`,
  });
  assert.equal(read, 0);
});

test('an agent run says what is wrong with a step or a call', async () => {
  const invalid = 'V5 agent execution returned an invalid';
  assert.equal(await failure({ kind: 'tool', call }, result), 'completed');
  assert.equal(
    await failure('search', result),
    `${invalid} step. It must be an object with a kind.`
  );
  assert.equal(
    await failure({ kind: 'done' }, result),
    `${invalid} step. kind must be "tool", "checkpoint" or "complete".`
  );
  assert.equal(
    await failure({ kind: 'tool' }, result),
    `${invalid} tool call. It must be a plain object.`
  );
  for (const [change, reason] of callCases) {
    const step = { kind: 'tool', call: { ...call, ...change } };
    assert.equal(
      await failure(step, result),
      `${invalid} tool call. ${reason}`
    );
  }
});

test('an agent run says what is wrong with a tool result', async () => {
  const refused =
    'V5 agent execution received an invalid or mismatched tool result.';
  const message =
    'error must be a plain object with a message when ok is false, not an Error. Its code is optional, but must be a string that is not blank.';
  const cases = [
    ['found', 'It must be an object with type, callId, tool, ok and output.'],
    [undefined, 'It must be an object with type, callId, tool, ok and output.'],
    [{ output: 'found' }, 'type must be "tool_result".'],
    [{ ...result, callId: 'call-2' }, 'callId must be the callId of the call.'],
    [{ ...result, tool: 'Search' }, 'tool must be the tool of the call.'],
    [{ ...result, ok: undefined }, 'ok must be true or false.'],
    [{ ...result, error: 'no' }, 'error must be left out when ok is true.'],
    [{ ...result, ok: false }, message],
    [{ ...result, ok: false, error: 'not found' }, message],
    [{ ...result, ok: false, error: new Error('not found') }, message],
    [{ ...result, ok: false, error: { message: 'x', code: 404 } }, message],
    [{ ...result, ok: false, error: { message: 'x', code: '' } }, message],
  ];
  for (const [answer, reason] of cases) {
    assert.equal(
      await failure({ kind: 'tool', call }, answer),
      `${refused} ${reason}`
    );
  }
});
