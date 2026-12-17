import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSystemPrompt,
  validateAgentDefinition,
  validateAgentRegistry,
} from '../dist/index.js';

function validAgent(overrides = {}) {
  return {
    id: 'support-agent',
    version: 1,
    systemPrompt: ['You are a support agent.'],
    retrievalDefaults: {
      namespace: ['docs'],
      topK: 5,
    },
    toolPolicy: {
      mode: 'allow',
      tools: ['search'],
    },
    ...overrides,
  };
}

test('validateAgentRegistry and validateAgentDefinition reject arrays, sparse lists, inherited fields, and invalid toolPolicy/topK', () => {
  assert.doesNotThrow(() =>
    validateAgentRegistry({ version: 1, agents: [validAgent()] })
  );

  // Array as registry or agent
  assert.throws(
    () =>
      validateAgentRegistry(
        Object.assign([], { version: 1, agents: [validAgent()] })
      ),
    /registry must be an object/
  );
  assert.throws(
    () => validateAgentDefinition(Object.assign([], validAgent())),
    /definition must be an object/
  );

  // Sparse agents, namespace, tools, and systemPrompt arrays
  const sparseAgents = [];
  sparseAgents.length = 1;
  assert.throws(
    () => validateAgentRegistry({ version: 1, agents: sparseAgents }),
    /definition must be an object/
  );

  const sparseNs = [];
  sparseNs.length = 1;
  assert.throws(
    () =>
      validateAgentDefinition(
        validAgent({ retrievalDefaults: { namespace: sparseNs } })
      ),
    /namespace must be a non-empty string array/
  );

  const sparseTools = [];
  sparseTools.length = 1;
  assert.throws(
    () =>
      validateAgentDefinition(
        validAgent({ toolPolicy: { mode: 'allow', tools: sparseTools } })
      ),
    /toolPolicy\.tools must be a string array/
  );

  const sparsePrompt = [];
  sparsePrompt.length = 1;
  assert.throws(
    () => validateAgentDefinition(validAgent({ systemPrompt: sparsePrompt })),
    /systemPrompt must be a non-empty string array/
  );

  // Null toolPolicy and unsafe topK
  assert.throws(
    () => validateAgentDefinition(validAgent({ toolPolicy: null })),
    /toolPolicy must be an object/
  );
  assert.throws(
    () =>
      validateAgentDefinition(
        validAgent({
          retrievalDefaults: {
            namespace: ['docs'],
            topK: Number.MAX_SAFE_INTEGER + 1,
          },
        })
      ),
    /topK must be a positive integer/
  );

  // Inherited agent fields
  assert.throws(
    () => validateAgentDefinition(Object.create(validAgent())),
    /agent id must be a non-empty string/
  );
});

test('buildSystemPrompt rejects null/array patch cleanly and renders valid patches', () => {
  const mdAgent = validAgent({
    systemPrompt: { format: 'markdown', template: 'Hello {{name}}' },
  });
  assert.equal(buildSystemPrompt(mdAgent, { name: 'World' }), 'Hello World');
  assert.throws(
    () => buildSystemPrompt(mdAgent, null),
    /patch must be an object/
  );
  assert.throws(
    () => buildSystemPrompt(mdAgent, []),
    /patch must be an object/
  );
});
