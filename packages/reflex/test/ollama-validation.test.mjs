import assert from 'node:assert/strict';
import test from 'node:test';
import { createOllamaReflexAdapterV1 } from '../dist/index.js';

const judge = () => ({ failure: false });

test('createOllamaReflexAdapterV1 validates options, modelId, and endpoint URLs', () => {
  assert.throws(() => createOllamaReflexAdapterV1(null), /options/i);
  assert.throws(() => createOllamaReflexAdapterV1([]), /options/i);
  assert.throws(
    () => createOllamaReflexAdapterV1({ modelId: 123, judge }),
    /model ID/i
  );

  for (const endpoint of [
    '',
    '   ',
    'not-a-url',
    'ftp://localhost:11434',
    123,
    null,
  ]) {
    assert.throws(
      () => createOllamaReflexAdapterV1({ modelId: 'local', endpoint, judge }),
      /endpoint/i
    );
  }
});

test('createOllamaReflexAdapterV1 trims multiple trailing slashes, preserves HTTP status on body read failure, and validates payload/eval_count', async () => {
  let calledUrl;
  const adapter = createOllamaReflexAdapterV1({
    modelId: 'local',
    endpoint: 'http://localhost:11434///',
    fetchImpl: async (url) => {
      calledUrl = url;
      return new Response(JSON.stringify({ response: 'ok', eval_count: -5 }), {
        status: 200,
      });
    },
    judge,
  });
  const res = await adapter.run({
    query: 'q',
    context: 'c',
    selectedAtomIds: [],
  });
  assert.equal(calledUrl, 'http://localhost:11434/api/generate');
  assert.equal(res.outputTokens, undefined);

  const nullPayloadAdapter = createOllamaReflexAdapterV1({
    modelId: 'local',
    fetchImpl: async () => new Response('null', { status: 200 }),
    judge,
  });
  await assert.rejects(
    () =>
      nullPayloadAdapter.run({ query: 'q', context: 'c', selectedAtomIds: [] }),
    /missing generated text/i
  );

  const failingBodyAdapter = createOllamaReflexAdapterV1({
    modelId: 'local',
    fetchImpl: async () => ({
      ok: false,
      status: 503,
      text: async () => {
        throw new Error('stream aborted');
      },
    }),
    judge,
  });
  await assert.rejects(
    () =>
      failingBodyAdapter.run({ query: 'q', context: 'c', selectedAtomIds: [] }),
    /Ollama generation failed \(503\)/
  );
});

test('createOllamaReflexAdapterV1 rejects endpoints whose query, hash, or credentials would corrupt the request URL', async () => {
  for (const endpoint of [
    'http://localhost:11434?x=1',
    'http://localhost:11434#frag',
    'http://user:secret@localhost:11434',
  ]) {
    assert.throws(
      () => createOllamaReflexAdapterV1({ modelId: 'local', endpoint, judge }),
      /without credentials, query, or hash/
    );
  }

  let calledUrl;
  const adapter = createOllamaReflexAdapterV1({
    modelId: 'local',
    endpoint: ' http://localhost:11434/ ',
    fetchImpl: async (url) => {
      calledUrl = url;
      return new Response(JSON.stringify({ response: 'ok' }), {
        status: 200,
      });
    },
    judge,
  });
  await adapter.run({ query: 'q', context: 'c', selectedAtomIds: [] });
  assert.equal(calledUrl, 'http://localhost:11434/api/generate');
});
