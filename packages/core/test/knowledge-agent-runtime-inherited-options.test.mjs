import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeRunV1,
  executeKnowledgeAgentRunV1,
} from '../dist/index.js';

const input = { question: 'hello' };
const readOnlyAgent = {
  id: 'reader',
  version: 1,
  systemPrompt: ['Read only.'],
  retrievalDefaults: { namespace: ['docs'] },
  toolPolicy: { mode: 'allow', tools: ['read'] },
};

// The model asks for a tool that the agent may not use, then finishes.
function setup() {
  const seen = { ran: [], saved: 0 };
  let step = 0;
  const required = {
    run: createKnowledgeRunV1({
      agentId: 'reader',
      imageStateRoot: `sha256-${'a'.repeat(64)}`,
      input,
      createdAt: 1,
    }),
    input,
    executeStep: async () =>
      step++ === 0
        ? {
            kind: 'tool',
            call: {
              type: 'tool_call',
              callId: 'c1',
              tool: 'delete_all',
              args: {},
            },
          }
        : { kind: 'complete', result: { ok: true } },
  };
  const optional = {
    now: () => 5,
    executeTool: async (call) => {
      seen.ran.push(call.tool);
      return {
        type: 'tool_result',
        callId: call.callId,
        tool: call.tool,
        ok: true,
        output: null,
      };
    },
    persist: async () => {
      seen.saved += 1;
    },
  };
  return { seen, required, optional };
}

async function assertBlocked(options, seen) {
  const result = await executeKnowledgeAgentRunV1(options);
  assert.equal(result.status, 'failed');
  assert.match(
    result.run.events.at(-1).payload.error,
    /agent reader does not allow tool: delete_all/
  );
  assert.deepEqual(seen.ran, []);
  assert.ok(seen.saved > 0);
}

test('the tool policy of an inherited agent still applies', async () => {
  const { seen, required, optional } = setup();
  const defaults = { ...optional, agent: readOnlyAgent };
  await assertBlocked(Object.assign(Object.create(defaults), required), seen);
});

test('options from a class with getters and methods are used', async () => {
  const { seen, required, optional } = setup();
  class Options {
    constructor() {
      Object.assign(this, { run: required.run, input: required.input });
      this.host = { ...optional, executeStep: required.executeStep };
    }
    get agent() {
      return readOnlyAgent;
    }
    now() {
      return this.host.now();
    }
    executeStep(context) {
      return this.host.executeStep(context);
    }
    executeTool(call) {
      return this.host.executeTool(call);
    }
    persist(run) {
      return this.host.persist(run);
    }
  }
  await assertBlocked(new Options(), seen);
});

test('the tool policy of an agent class still applies', async () => {
  const { seen, required, optional } = setup();
  class ReadOnlyAgent {
    version = 1;
    systemPrompt = readOnlyAgent.systemPrompt;
    retrievalDefaults = readOnlyAgent.retrievalDefaults;
    get id() {
      return 'reader';
    }
    get toolPolicy() {
      return readOnlyAgent.toolPolicy;
    }
  }
  await assertBlocked(
    { ...required, ...optional, agent: new ReadOnlyAgent() },
    seen
  );
});

test('an inherited maxSteps limits the run', async () => {
  const { required, optional } = setup();
  const options = Object.assign(Object.create({ maxSteps: 1 }), required, {
    ...optional,
  });
  const result = await executeKnowledgeAgentRunV1(options);
  assert.match(result.run.events.at(-1).payload.error, /exceeded maxSteps=1/);
});

test('inherited tool recording options are used', async () => {
  const { required, optional } = setup();
  const phases = [];
  class Recorder {
    recordToolCalls = true;
    phases = phases;
  }
  Recorder.prototype.onToolEvent = function ({ phase }) {
    this.phases.push(phase);
  };
  const defaults = Object.assign(new Recorder(), optional);
  const options = Object.assign(Object.create(defaults), required);
  const result = await executeKnowledgeAgentRunV1(options);
  assert.equal(result.status, 'completed');
  assert.deepEqual(phases, ['call', 'result']);
  const kinds = result.run.events.map(({ kind }) => kind);
  assert.ok(kinds.includes('run.tool_called'));
  assert.ok(kinds.includes('run.tool_completed'));
});
