import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  buildSystemPrompt,
  createLivePack,
  getAgent,
  isToolAllowed,
  mountPack,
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

test('a misspelled field of an agent definition is an error when a pack is built', async () => {
  const docs = [{ id: 'a', text: 'Refunds take five days.' }];
  const { toolPolicy, retrievalDefaults } = validAgent();
  const cases = [
    [{ toolPolicy: undefined, toolPolcy: toolPolicy }, 'toolPolcy'],
    [{ tool_policy: toolPolicy }, 'tool_policy'],
    [{ tools: ['search'] }, 'tools'],
    [
      { retrievalDefaults: { ...retrievalDefaults, sources: ['a.md'] } },
      'retrievalDefaults.sources',
    ],
    [
      { toolPolicy: { ...toolPolicy, except: ['search'] } },
      'toolPolicy.except',
    ],
  ];
  for (const [change, field] of cases) {
    const agent = validAgent(change);
    const expected = {
      message: new RegExp(
        `^agent support-agent has an unknown field "${field.replaceAll('.', '\\.')}"\\. Known fields: `
      ),
    };
    assert.throws(() => validateAgentDefinition(agent), expected);
    assert.throws(
      () => validateAgentRegistry({ version: 1, agents: [agent] }),
      expected
    );
    await assert.rejects(buildPack(docs, { agents: [agent] }), expected);
  }
});

test('a pack that already has an unknown agent field still loads and changes', async () => {
  const docs = [{ id: 'a', text: 'Refunds take five days.' }];
  const agents = [validAgent({ description: 'Answers support questions.' })];
  const bytes = Buffer.from(await buildPack(docs, { agents, format: 3 }));
  // Rename the field in the stored JSON, as if an older version had written it.
  const at = bytes.indexOf('"description"');
  assert.ok(at > 0);
  bytes.write('"Description"', at);
  const stored = await mountPack({ src: new Uint8Array(bytes) });
  const live = await createLivePack(stored, [
    { id: 'b', text: 'Returns are free.' },
  ]);
  const saved = await mountPack({ src: await live.serialize() });
  for (const pack of [stored, saved]) {
    const agent = getAgent(pack, 'support-agent');
    assert.equal(agent.Description, 'Answers support questions.');
    assert.equal(isToolAllowed(agent, 'search'), true);
    assert.equal(isToolAllowed(agent, 'delete_account'), false);
  }
});
