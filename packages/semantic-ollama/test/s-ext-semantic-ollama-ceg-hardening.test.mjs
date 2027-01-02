import assert from 'node:assert/strict';
import test from 'node:test';
import { proposeCegWithOllama } from '../dist/index.js';

const mockFetch = async () => ({
  ok: true,
  async json() {
    return { message: { content: '{"concepts":[]}' } };
  },
});

test('proposeCegWithOllama rejects endpoints with whitespace, control chars, dot-segments, or encoded slashes', async () => {
  for (const badEndpoint of [
    'http://ollama.test/a b',
    'http://ollama.test/\r',
    'http://ollama.test/\t',
    'http://ollama.test/\n',
    'http://ollama.test/a/../b',
    'http://ollama.test/a/%2e%2e/b',
    'http://ollama.test/a%2fb',
    'http://ollama.test/a\\b',
    'http://ollama.test/\uD800',
  ]) {
    await assert.rejects(
      () =>
        proposeCegWithOllama({
          evidence: [],
          schema: {},
          endpoint: badEndpoint,
          fetchImpl: async () => {
            throw new Error('should not fetch');
          },
        }),
      /Ollama CEG endpoint must be a valid http\(s\) URL/,
      `expected rejection for ${JSON.stringify(badEndpoint)}`
    );
  }
});

test('proposeCegWithOllama rejects non-JSON-serializable schema, sparse evidence, and exotic inputs', async () => {
  const circular = {};
  circular.self = circular;

  for (const badSchema of [undefined, circular, { n: 1n }, () => {}]) {
    await assert.rejects(
      () =>
        proposeCegWithOllama({
          evidence: [],
          schema: badSchema,
          fetchImpl: mockFetch,
        }),
      /Ollama CEG schema must be JSON-serializable/
    );
  }

  const sparseProto = Object.create(Array.prototype);
  sparseProto[0] = { id: 'e1', text: 'leaked' };
  const sparseEvidence = Object.setPrototypeOf([,], sparseProto);
  await assert.rejects(
    () =>
      proposeCegWithOllama({
        evidence: sparseEvidence,
        schema: {},
        fetchImpl: mockFetch,
      }),
    /must not be sparse/
  );

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  const tagSpoofedError = Object.defineProperty(
    Object.setPrototypeOf(new Error('y'), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return arguments;
  })(1);

  for (const badInput of [
    null,
    [],
    Object.assign(new Date(), { evidence: [], schema: {} }),
    Object.assign(strippedError, { evidence: [], schema: {} }),
    Object.assign(tagSpoofedError, { evidence: [], schema: {} }),
    Object.assign(argsObj, { evidence: [], schema: {} }),
  ]) {
    await assert.rejects(
      () => proposeCegWithOllama(badInput),
      /must be a plain object/
    );
  }

  const { proxy: revokedEvidence, revoke: revokeEvidence } = Proxy.revocable(
    [],
    {}
  );
  revokeEvidence();
  await assert.rejects(
    () =>
      proposeCegWithOllama({
        evidence: revokedEvidence,
        schema: {},
        fetchImpl: mockFetch,
      }),
    /Ollama CEG evidence must be an array/
  );

  const { proxy: revokedInput, revoke: revokeInput } = Proxy.revocable(
    { evidence: [], schema: {} },
    {}
  );
  revokeInput();
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
  for (const bad of [
    revokedInput,
    strippedWeakRef,
    strippedRegistry,
    strippedPromise,
  ]) {
    await assert.rejects(
      () => proposeCegWithOllama(bad),
      /must be a plain object/
    );
  }
});

test('proposeCegWithOllama rejects malformed responses, exotic body objects, and __proto__ output keys', async () => {
  for (const badResp of [null, undefined, {}, { ok: true, json: 'nope' }]) {
    await assert.rejects(
      () =>
        proposeCegWithOllama({
          evidence: [],
          schema: {},
          fetchImpl: async () => badResp,
        }),
      /CEG_PRODUCER_OUTPUT_INVALID/
    );
  }

  for (const exoticBody of [
    Object.assign(new Date(), { message: { content: '{"concepts":[]}' } }),
    Object.assign(new Map(), { message: { content: '{"concepts":[]}' } }),
    { message: Object.assign(new Date(), { content: '{"concepts":[]}' }) },
  ]) {
    await assert.rejects(
      () =>
        proposeCegWithOllama({
          evidence: [],
          schema: {},
          fetchImpl: async () => ({
            ok: true,
            async json() {
              return exoticBody;
            },
          }),
        }),
      /CEG_PRODUCER_OUTPUT_INVALID/
    );
  }

  for (const poisonedJson of [
    '{"__proto__":{"polluted":true}}',
    '{"nested":{"__proto__":{"polluted":true}}}',
    '{"list":[{"__proto__":{"polluted":true}}]}',
  ]) {
    await assert.rejects(
      () =>
        proposeCegWithOllama({
          evidence: [],
          schema: {},
          fetchImpl: async () => ({
            ok: true,
            async json() {
              return { message: { content: poisonedJson } };
            },
          }),
        }),
      /CEG_PRODUCER_OUTPUT_INVALID/
    );
  }
});

test('proposeCegWithOllama rejects stripped URL/URLSearchParams, rejected Promise without unhandledRejection, huge sparse evidence in O(1), and 0->-0 mutating length', async () => {
  const rejectedPromise = Promise.reject(new Error('probe-reject'));
  rejectedPromise.catch(() => {});
  for (const exotic of [
    Object.setPrototypeOf(new URL('https://example.test'), null),
    Object.setPrototypeOf(new URLSearchParams('a=1'), null),
    Object.setPrototypeOf(rejectedPromise, null),
  ]) {
    await assert.rejects(
      () => proposeCegWithOllama(exotic),
      /must be a plain object/
    );
  }

  const hugeSparse = new Array(10_000_000);
  const start = performance.now();
  await assert.rejects(
    () =>
      proposeCegWithOllama({
        evidence: hugeSparse,
        schema: {},
        fetchImpl: mockFetch,
      }),
    /must not be sparse/
  );
  assert.ok(performance.now() - start < 200);

  let lenReads = 0;
  const negZeroMut = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () =>
      proposeCegWithOllama({
        evidence: negZeroMut,
        schema: {},
        fetchImpl: mockFetch,
      }),
    /mutated during read/
  );
});
