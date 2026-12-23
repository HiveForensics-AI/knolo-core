import assert from 'node:assert/strict';
import test from 'node:test';
import { proposeCegWithOllama } from '../dist/index.js';

test('local model adapter returns parsed JSON and rejects malformed text', async () => {
  const good = await proposeCegWithOllama({
    evidence: [{ id: 'sha256-aa', text: 'The agreement may terminate.' }],
    schema: { relations: ['permits'] },
    endpoint: 'http://ollama.test',
    model: 'mock',
    fetchImpl: async () => ({
      ok: true,
      async json() {
        return { message: { content: '{"concepts":[],"relations":[],"bindings":[],"aliases":[]}' } };
      },
    }),
  });
  assert.deepEqual(good.output.relations, []);
  assert.match(good.prompt, /may terminate/);
  await assert.rejects(
    () => proposeCegWithOllama({
      evidence: [],
      schema: {},
      fetchImpl: async () => ({ ok: true, async json() { return { message: { content: 'not json' } }; } }),
    }),
    /CEG_PRODUCER_OUTPUT_INVALID/,
  );
  await assert.rejects(
    () => proposeCegWithOllama({
      evidence: [],
      schema: {},
      fetchImpl: async () => ({ ok: true, async json() { return { message: { content: '```json\n{"concepts":[]}\n```' } }; } }),
    }),
    /CEG_PRODUCER_OUTPUT_INVALID/,
  );
});

test('local model adapter normalizes trailing slashes and rejects null/non-JSON response bodies', async () => {
  let requestedUrl = null;
  await proposeCegWithOllama({
    evidence: [],
    schema: {},
    endpoint: 'http://ollama.test///',
    fetchImpl: async (url) => {
      requestedUrl = url;
      return {
        ok: true,
        async json() {
          return { message: { content: '{"concepts":[]}' } };
        },
      };
    },
  });
  assert.equal(requestedUrl, 'http://ollama.test/api/chat');

  for (const response of [
    { ok: true, async json() { return null; } },
    { ok: true, async json() { return { message: null }; } },
    { ok: true, async json() { throw new SyntaxError('Unexpected token <'); } },
  ]) {
    await assert.rejects(
      () => proposeCegWithOllama({ evidence: [], schema: {}, fetchImpl: async () => response }),
      /CEG_PRODUCER_OUTPUT_INVALID/,
    );
  }
});

test('local model adapter rejects invalid endpoints, blank models, inherited fields, and non-object JSON outputs', async () => {
  for (const badEndpoint of ['', '   ', 'file:///etc/passwd', 'ftp://ollama.test', 'http://user:pass@ollama.test', 'http://ollama.test?q=1', 'http://ollama.test#frag']) {
    await assert.rejects(
      () => proposeCegWithOllama({ evidence: [], schema: {}, endpoint: badEndpoint, fetchImpl: async () => { throw new Error('should not fetch'); } }),
      /Ollama CEG endpoint must be a valid http\(s\) URL/,
    );
  }

  for (const badModel of ['', '   ']) {
    await assert.rejects(
      () => proposeCegWithOllama({ evidence: [], schema: {}, model: badModel, fetchImpl: async () => { throw new Error('should not fetch'); } }),
      /Ollama CEG model must be a non-empty string/,
    );
  }

  const inheritedBody = Object.create({ message: { content: '{"concepts":[]}' } });
  const inheritedContent = { message: Object.create({ content: '{"concepts":[]}' }) };
  for (const payload of [inheritedBody, inheritedContent]) {
    await assert.rejects(
      () => proposeCegWithOllama({ evidence: [], schema: {}, fetchImpl: async () => ({ ok: true, async json() { return payload; } }) }),
      /CEG_PRODUCER_OUTPUT_INVALID/,
    );
  }

  for (const nonObject of ['null', '[]', '42', '"text"', 'true']) {
    await assert.rejects(
      () => proposeCegWithOllama({ evidence: [], schema: {}, fetchImpl: async () => ({ ok: true, async json() { return { message: { content: nonObject } }; } }) }),
      /CEG_PRODUCER_OUTPUT_INVALID/,
    );
  }
});
