import assert from 'node:assert/strict';
import test from 'node:test';
import { createOllamaReflexAdapterV1 } from '../dist/index.js';

const okFetch = () => async (url, init) => ({
  ok: true,
  status: 200,
  json: async () => ({ response: 'approved', eval_count: 3 }),
  text: async () => '',
  url,
  init,
});

test('createOllamaReflexAdapterV1 trims padded endpoint, modelId, and revision before request dispatch', async () => {
  let calledUrl;
  let sentBody;
  const adapter = createOllamaReflexAdapterV1({
    modelId: '  llama3:8b  ',
    revision: '  rev-2026  ',
    endpoint: '  http://localhost:11434///  ',
    fetchImpl: async (url, init) => {
      calledUrl = url;
      sentBody = JSON.parse(init.body);
      return new Response(
        JSON.stringify({ response: 'approved', eval_count: 5 }),
        {
          status: 200,
        }
      );
    },
    judge: () => ({ failure: false }),
  });

  assert.equal(adapter.modelId, 'llama3:8b');
  assert.equal(adapter.revision, 'rev-2026');
  await adapter.run({ query: 'hello', context: 'ctx', selectedAtomIds: [] });
  assert.equal(calledUrl, 'http://localhost:11434/api/generate');
  assert.equal(sentBody.model, 'llama3:8b');
});

test('createOllamaReflexAdapterV1 validates revision, generationOptions, thinking, and judge outputs', async () => {
  const judge = () => ({ failure: false });

  for (const badRevision of ['', '   ', 123, null]) {
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'local',
          revision: badRevision,
          judge,
        }),
      /revision/i
    );
  }

  for (const badGenOpts of [null, [], 'temperature=0', 42]) {
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'local',
          generationOptions: badGenOpts,
          judge,
        }),
      /generationOptions/i
    );
  }

  for (const badThinking of ['extreme', '', 1, null, {}]) {
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'local',
          thinking: badThinking,
          judge,
        }),
      /thinking/i
    );
  }

  for (const badJudgment of [
    null,
    'ok',
    {},
    { failure: 'no' },
    { failure: false, policyViolation: 'yes' },
  ]) {
    const adapter = createOllamaReflexAdapterV1({
      modelId: 'local',
      fetchImpl: okFetch(),
      judge: () => badJudgment,
    });
    await assert.rejects(
      () => adapter.run({ query: 'q', context: 'c', selectedAtomIds: [] }),
      /output judge/i
    );
  }

  const valid = createOllamaReflexAdapterV1({
    modelId: 'local',
    thinking: 'medium',
    fetchImpl: okFetch(),
    judge: () => ({ failure: false, policyViolation: true }),
  });
  const res = await valid.run({
    query: 'q',
    context: 'c',
    selectedAtomIds: [],
  });
  assert.equal(res.failure, false);
  assert.equal(res.policyViolation, true);
});
