import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertToolAllowed,
  buildPack,
  buildSystemPrompt,
  getAgent,
  isToolAllowed,
  listAgents,
  mountPack,
  resolveAgent,
  validateAgentDefinition,
  validateAgentRegistry,
} from '../dist/index.js';

function makeAgent(overrides = {}) {
  return {
    id: 'ops.agent',
    version: 1,
    systemPrompt: ['Be concise.'],
    retrievalDefaults: {
      namespace: ['ops'],
      topK: 4,
    },
    ...overrides,
  };
}

test('isToolAllowed and assertToolAllowed fail closed on malformed agents, falsy/unknown toolPolicy, non-array tools, and inherited policies', () => {
  for (const badAgent of [
    null,
    undefined,
    [],
    'ops',
    Object.create(makeAgent()),
    Object.assign(
      Object.create({ toolPolicy: { mode: 'allow', tools: ['read'] } }),
      { id: 'ops.agent' }
    ),
  ]) {
    assert.equal(isToolAllowed(badAgent, 'read'), false);
    assert.throws(() => assertToolAllowed(badAgent, 'read'), /does not allow tool/);
  }

  for (const badTool of ['', '   ', null, undefined, 123, Symbol('x')]) {
    assert.equal(isToolAllowed(makeAgent(), badTool), false);
    assert.throws(() => assertToolAllowed(makeAgent(), badTool), /does not allow tool/);
  }

  // Falsy non-undefined toolPolicy must fail closed rather than allow all
  for (const falsyPolicy of [null, false, 0, '']) {
    const agent = makeAgent({ toolPolicy: falsyPolicy });
    assert.equal(isToolAllowed(agent, 'delete_data'), false);
    assert.throws(
      () => assertToolAllowed(agent, 'delete_data'),
      /agent ops\.agent does not allow tool: delete_data/
    );
  }

  // Unknown mode must fail closed rather than falling through to deny-list allow
  for (const badMode of ['ALLOW', 'block', '', null, undefined, 1]) {
    const agent = makeAgent({
      toolPolicy: { mode: badMode, tools: ['read_data'] },
    });
    assert.equal(isToolAllowed(agent, 'delete_data'), false);
    assert.throws(() => assertToolAllowed(agent, 'delete_data'));
  }

  // String tools must not allow substring matches; sparse/blank tools must fail closed
  assert.equal(
    isToolAllowed(
      makeAgent({ toolPolicy: { mode: 'allow', tools: 'read_data' } }),
      'read'
    ),
    false
  );
  const sparse = [];
  sparse.length = 1;
  assert.equal(
    isToolAllowed(makeAgent({ toolPolicy: { mode: 'deny', tools: sparse } }), 'read'),
    false
  );
  assert.equal(
    isToolAllowed(makeAgent({ toolPolicy: { mode: 'deny', tools: ['  '] } }), 'read'),
    false
  );

  // Getter TOCTOU on toolPolicy must only read once
  let reads = 0;
  const toctouAgent = {
    ...makeAgent(),
    get toolPolicy() {
      reads += 1;
      return reads === 1
        ? { mode: 'allow', tools: ['read_data'] }
        : { mode: 'allow', tools: ['delete_data'] };
    },
  };
  assert.equal(isToolAllowed(toctouAgent, 'read_data'), true);
  assert.equal(reads, 1);
});

test('validateAgentDefinition and validateAgentRegistry validate optional fields, own retrievalDefaults, and getter TOCTOU', () => {
  assert.throws(
    () => validateAgentDefinition(makeAgent({ name: 123 })),
    /name must be a string/
  );
  assert.throws(
    () => validateAgentDefinition(makeAgent({ description: null })),
    /description must be a string/
  );
  assert.throws(
    () => validateAgentDefinition(makeAgent({ metadata: [] })),
    /metadata must be a plain object/
  );
  assert.throws(
    () => validateAgentDefinition(makeAgent({ metadata: { score: Number.NaN } })),
    /metadata\.score must be/
  );
  assert.throws(
    () =>
      validateAgentDefinition(
        makeAgent({
          retrievalDefaults: { namespace: ['ops'], queryExpansion: 'bad' },
        })
      ),
    /queryExpansion must be a plain object/
  );
  assert.throws(
    () =>
      validateAgentDefinition(
        makeAgent({
          retrievalDefaults: { namespace: ['ops'], semantic: [] },
        })
      ),
    /semantic must be a plain object/
  );

  // Inherited retrievalDefaults.topK / minScore must be ignored rather than silently passed to query validation
  const inheritedDefaults = Object.create({ topK: 0, minScore: -5 });
  inheritedDefaults.namespace = ['ops'];
  assert.doesNotThrow(() =>
    validateAgentDefinition(makeAgent({ retrievalDefaults: inheritedDefaults }))
  );

  // Duplicate id via getter TOCTOU must still be caught in validateAgentRegistry
  let idReads = 0;
  const shifting = {
    ...makeAgent(),
    get id() {
      idReads += 1;
      return idReads === 1 ? 'ops.agent' : 'other.agent';
    },
  };
  assert.throws(
    () =>
      validateAgentRegistry({
        version: 1,
        agents: [makeAgent(), shifting],
      }),
    /agent id must be unique: ops\.agent/
  );
  assert.equal(idReads, 1);
});

test('buildSystemPrompt validates agent shape and patch value types while keeping valid values intact', () => {
  assert.throws(() => buildSystemPrompt(null, {}), TypeError);
  assert.throws(
    () => buildSystemPrompt({ id: 'a', systemPrompt: { format: 'html', template: 'hi' } }, {}),
    /markdown template/
  );

  const mdAgent = makeAgent({
    systemPrompt: { format: 'markdown', template: 'Hello {{name}}!' },
  });
  for (const badValue of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, Symbol('x'), {}, []]) {
    assert.throws(
      () => buildSystemPrompt(mdAgent, { name: badValue }),
      TypeError
    );
  }
  assert.equal(buildSystemPrompt(mdAgent, { name: 'Ada' }), 'Hello Ada!');
});

test('resolveAgent clones namespace arrays, preserves defaults against undefined overrides, and rejects malformed query objects', async () => {
  const pack = await mountPack({
    src: await buildPack(
      [{ id: 'd1', namespace: 'ops', text: 'ops runbook entry' }],
      {
        agents: [
          makeAgent({
            retrievalDefaults: {
              namespace: ['ops'],
              topK: 7,
              minScore: 0.25,
              requirePhrases: ['runbook'],
            },
          }),
        ],
      }
    ),
  });

  // Malformed input / query / nested query options must throw instead of spreading strings/arrays
  assert.throws(() => resolveAgent(pack, null), /input must be an object/);
  assert.throws(
    () => resolveAgent(pack, { agentId: 'ops.agent', query: 'bad' }),
    /query must be a plain object/
  );
  assert.throws(
    () => resolveAgent(pack, { agentId: 'ops.agent', query: { semantic: 'bad' } }),
    /query\.semantic must be a plain object/
  );
  assert.throws(
    () =>
      resolveAgent(pack, {
        agentId: 'ops.agent',
        query: { queryExpansion: [] },
      }),
    /query\.queryExpansion must be a plain object/
  );

  // Explicit undefined in caller query must not wipe agent defaults
  const resolved = resolveAgent(pack, {
    agentId: 'ops.agent',
    query: { topK: undefined, minScore: undefined },
  });
  assert.equal(resolved.retrievalOptions.topK, 7);
  assert.equal(resolved.retrievalOptions.minScore, 0.25);

  // Mutating returned namespace/requirePhrases must not mutate the mounted pack's agent defaults
  resolved.retrievalOptions.namespace.push('secret');
  resolved.retrievalOptions.requirePhrases.push('tampered');
  const again = resolveAgent(pack, { agentId: 'ops.agent' });
  assert.deepEqual(again.retrievalOptions.namespace, ['ops']);
  assert.deepEqual(again.retrievalOptions.requirePhrases, ['runbook']);

  // listAgents / getAgent stay safe on malformed packs
  assert.deepEqual(listAgents(null), []);
  assert.deepEqual(listAgents({ meta: Object.create({ agents: { agents: [makeAgent()] } }) }), []);
  assert.equal(getAgent(null, 'ops.agent'), undefined);
  assert.equal(getAgent(pack, ''), undefined);
});
