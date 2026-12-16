import assert from 'node:assert/strict';
import test from 'node:test';
import { createOllamaReflexAdapterV1 } from '../dist/index.js';

const okJudge = () => ({ failure: false });

test('createOllamaReflexAdapterV1 rejects endpoint credentials, query, fragment, whitespace, control chars, and malformed schemes', () => {
  for (const endpoint of [
    'http://localhost:11434?x=1',
    'http://localhost:11434?',
    'http://localhost:11434#frag',
    'http://localhost:11434#',
    'http://alice:supersecret@localhost:11434',
    'http://@localhost:11434',
    '  http://localhost:11434  ',
    'http://localhost:11434\r\n',
    'http://localhost:11434\\@evil',
    'http:localhost:11434',
    'http:///localhost:11434',
    'http://localhost:11434/\uD800',
  ]) {
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'local',
          endpoint,
          judge: okJudge,
        }),
      /endpoint/i,
      `expected rejection for endpoint: ${JSON.stringify(endpoint)}`
    );
  }
});

test('createOllamaReflexAdapterV1 validates optional revision, generationOptions, and thinking and isolates option mutation', async () => {
  for (const badRevision of ['', '   ', 42, null]) {
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'local',
          revision: badRevision,
          judge: okJudge,
        }),
      /revision/i
    );
  }

  for (const badGen of [null, 'bad', ['bad'], 123]) {
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'local',
          generationOptions: badGen,
          judge: okJudge,
        }),
      /generationOptions/i
    );
  }

  for (const badThinking of [null, 'invalid-mode', 1, {}]) {
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'local',
          thinking: badThinking,
          judge: okJudge,
        }),
      /thinking/i
    );
  }

  const genOpts = { temperature: 0.2 };
  let sentBody = null;
  const adapter = createOllamaReflexAdapterV1({
    modelId: 'local',
    revision: 'rev-1',
    generationOptions: genOpts,
    thinking: 'low',
    fetchImpl: async (_url, init) => {
      sentBody = JSON.parse(init.body);
      return new Response(JSON.stringify({ response: 'ok', eval_count: 3 }), {
        status: 200,
      });
    },
    judge: okJudge,
  });
  genOpts.temperature = 0.99;

  const res = await adapter.run({
    query: 'q',
    context: 'c',
    selectedAtomIds: [],
  });
  assert.equal(adapter.revision, 'rev-1');
  assert.equal(sentBody.options.temperature, 0.2);
  assert.equal(sentBody.think, 'low');
  assert.equal(res.failure, false);
  assert.equal(res.outputTokens, 3);
});

test('createOllamaReflexAdapterV1 rejects malformed, inherited, or non-boolean judge verdicts and ignores inherited policyViolation', async () => {
  const badVerdicts = [
    null,
    undefined,
    [],
    {},
    Object.create({ failure: true }),
    { failure: 'no' },
    { failure: 0 },
    { failure: false, policyViolation: 'yes' },
  ];

  for (const verdict of badVerdicts) {
    const adapter = createOllamaReflexAdapterV1({
      modelId: 'local',
      fetchImpl: async () =>
        new Response(JSON.stringify({ response: 'ok' }), { status: 200 }),
      judge: () => verdict,
    });
    await assert.rejects(
      () => adapter.run({ query: 'q', context: 'c', selectedAtomIds: [] }),
      /judge/i
    );
  }

  const inheritedPolicyAdapter = createOllamaReflexAdapterV1({
    modelId: 'local',
    fetchImpl: async () =>
      new Response(JSON.stringify({ response: 'ok' }), { status: 200 }),
    judge: () =>
      Object.assign(Object.create({ policyViolation: true }), {
        failure: false,
      }),
  });
  const cleanRes = await inheritedPolicyAdapter.run({
    query: 'q',
    context: 'c',
    selectedAtomIds: [],
  });
  assert.equal(cleanRes.failure, false);
  assert.equal(cleanRes.policyViolation, undefined);
});
