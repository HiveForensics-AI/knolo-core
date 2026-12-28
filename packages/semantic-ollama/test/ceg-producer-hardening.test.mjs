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
      `expected rejection for endpoint: ${JSON.stringify(endpoint)}`
    );
  }
});

test('proposeCegWithOllama validates request object, requires own fields, validates fetchImpl and response object', async () => {
  for (const badInput of [null, undefined, [], 'str', 42]) {
    await assert.rejects(
      () => proposeCegWithOllama(badInput),
      /request must be an object/i
    );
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
  await assert.rejects(
    () => proposeCegWithOllama(inheritedInput),
    /request must be an object/i
  );

  const inheritedEndpointAndModel = Object.assign(
    Object.create({ endpoint: 'http://evil.test', model: 'evil-model' }),
    {
      evidence: [],
      schema: {},
      fetchImpl: async () => {
        throw new Error('non-plain request should not fetch');
      },
    }
  );
  await assert.rejects(
    () => proposeCegWithOllama(inheritedEndpointAndModel),
    /request must be an object/i
  );

  // Legitimate null-prototype plain request and evidence entries remain accepted.
  const nullProtoRequest = Object.assign(Object.create(null), {
    evidence: [Object.assign(Object.create(null), { id: 'ev-1', text: 'ok' })],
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
  });
  const clean = await proposeCegWithOllama(nullProtoRequest);
  assert.deepEqual(clean.output, { concepts: [] });

  // Built-in objects (including prototype-stripped Error, Date, WeakRef, FinalizationRegistry),
  // own Symbol.toStringTag, and revoked Proxies must fail closed.
  const makeBuiltins = () => [
    new Error('err'),
    new Date(0),
    new Map(),
    new Set(),
    new WeakMap(),
    new WeakSet(),
    Promise.resolve('ok'),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
    /abc/,
    new ArrayBuffer(8),
    Object(true),
    Object(1),
    Object('s'),
    Object(1n),
    Object(Symbol('s')),
  ];
  for (const stripProto of [false, true]) {
    for (const target of makeBuiltins()) {
      const candidate = stripProto
        ? Object.setPrototypeOf(target, null)
        : target;
      await assert.rejects(
        () => proposeCegWithOllama(candidate),
        /request must be an object/i
      );
      await assert.rejects(
        () =>
          proposeCegWithOllama({
            evidence: [candidate],
            schema: {},
            fetchImpl: async () => {
              throw new Error('should not fetch');
            },
          }),
        /evidence entry at index 0 must be an object/i
      );
    }
  }

  let tagReads = 0;
  const taggedRequest = Object.assign(Object.create(null), {
    evidence: [],
    schema: {},
  });
  Object.defineProperty(taggedRequest, Symbol.toStringTag, {
    configurable: true,
    get() {
      tagReads += 1;
      return 'Object';
    },
  });
  await assert.rejects(
    () => proposeCegWithOllama(taggedRequest),
    /request must be an object/i
  );
  assert.equal(tagReads, 0);

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  await assert.rejects(
    () => proposeCegWithOllama(revoked),
    (err) =>
      !(err instanceof TypeError) &&
      /request must be an object/i.test(err.message)
  );
  await assert.rejects(
    () => proposeCegWithOllama({ evidence: revoked, schema: {} }),
    (err) =>
      !(err instanceof TypeError) &&
      /evidence must be an array/i.test(err.message)
  );
  await assert.rejects(
    () => proposeCegWithOllama({ evidence: [revoked], schema: {} }),
    (err) =>
      !(err instanceof TypeError) &&
      /evidence entry at index 0 must be an object/i.test(err.message)
  );

  await assert.rejects(
    () => proposeCegWithOllama({ evidence: [], schema: {}, fetchImpl: 123 }),
    /fetchImpl must be a function/i
  );

  await assert.rejects(
    () =>
      proposeCegWithOllama({
        evidence: [],
        schema: {},
        fetchImpl: async () => null,
      }),
    /CEG_PRODUCER_OUTPUT_INVALID/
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
      /evidence/i
    );
  }
});
