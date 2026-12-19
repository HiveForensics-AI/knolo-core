import assert from 'node:assert/strict';
import test from 'node:test';
import { proposeCegWithOllama } from '../dist/index.js';

test('proposeCegWithOllama rejects empty query/hash, empty userinfo, whitespace/control chars, backslashes, malformed schemes, and lone surrogates', async () => {
  for (const endpoint of [
    'http://ollama.test?',
    'http://ollama.test#',
    'http://@ollama.test',
    '  http://ollama.test  ',
    'http://ollama.test\r\n',
    'http://ollama.test\\@evil',
    'http:ollama.test',
    'http:///ollama.test',
    'http://ollama.test/\uD800',
  ]) {
    await assert.rejects(
      () =>
        proposeCegWithOllama({
          evidence: [],
          schema: {},
          endpoint,
          fetchImpl: async () => {
            throw new Error('should not fetch');
          },
        }),
      /Ollama CEG endpoint must be a valid http\(s\) URL/,
      `expected rejection for endpoint: ${JSON.stringify(endpoint)}`,
    );
  }
});

test('proposeCegWithOllama validates request object, requires own fields, validates fetchImpl and response object', async () => {
  for (const badInput of [null, undefined, [], 'str', 42]) {
    await assert.rejects(() => proposeCegWithOllama(badInput), /request must be an object/i);
  }

  const inheritedInput = Object.create({
    evidence: [],
    schema: {},
    endpoint: 'http://evil.test',
    model: 'evil-model',
    fetchImpl: async () => {
      throw new Error('inherited fetchImpl should not run');
    },
  });
  await assert.rejects(() => proposeCegWithOllama(inheritedInput), /evidence must be an array/i);

  const inheritedEndpointAndModel = Object.assign(
    Object.create({ endpoint: 'http://evil.test', model: 'evil-model' }),
    {
      evidence: [],
      schema: {},
      fetchImpl: async (url, init) => {
        const body = JSON.parse(init.body);
        assert.equal(url, 'http://127.0.0.1:11434/api/chat');
        assert.equal(body.model, 'qwen3:4b');
        return {
          ok: true,
          async json() {
            return { message: { content: '{"concepts":[]}' } };
          },
        };
      },
    },
  );
  const clean = await proposeCegWithOllama(inheritedEndpointAndModel);
  assert.deepEqual(clean.output, { concepts: [] });

  await assert.rejects(
    () => proposeCegWithOllama({ evidence: [], schema: {}, fetchImpl: 123 }),
    /fetchImpl must be a function/i,
  );

  await assert.rejects(
    () => proposeCegWithOllama({ evidence: [], schema: {}, fetchImpl: async () => null }),
    /CEG_PRODUCER_OUTPUT_INVALID/,
  );
});

test('proposeCegWithOllama rejects sparse or malformed evidence items and normalizes own id/text pairs', async () => {
  const sparse = new Array(2);
  sparse[1] = { id: 'ev-1', text: 'ok' };
  const inheritedEntry = Object.create({ id: 'ev-1', text: 'ok' });

  for (const badEvidence of [
    sparse,
    [null],
    [[]],
    [inheritedEntry],
    [{ id: '', text: 'ok' }],
    [{ id: '   ', text: 'ok' }],
    [{ id: 123, text: 'ok' }],
    [{ id: 'ev-1', text: null }],
    [{ id: 'ev-1', text: 42 }],
  ]) {
    await assert.rejects(
      () =>
        proposeCegWithOllama({
          evidence: badEvidence,
          schema: {},
          fetchImpl: async () => {
            throw new Error('should not fetch');
          },
        }),
      /evidence/i,
    );
  }
});
