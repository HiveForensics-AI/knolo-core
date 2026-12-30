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

test('createOllamaReflexAdapterV1 rejects revoked Proxy and exotic built-in objects for options, generationOptions, and judge output', async () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();
  const judge = () => ({ failure: false });

  assert.throws(
    () => createOllamaReflexAdapterV1(revoked),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Ollama adapter options must be an object\./.test(err.message)
  );

  assert.throws(
    () =>
      createOllamaReflexAdapterV1({
        modelId: 'local',
        generationOptions: revoked,
        judge,
      }),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Ollama generationOptions must be an object\./.test(err.message)
  );

  const strippedDate = Object.setPrototypeOf(new Date(), null);
  for (const exotic of [new Date(), new Map(), /re/, strippedDate]) {
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'local',
          generationOptions: exotic,
          judge,
        }),
      /Ollama generationOptions must be an object\./
    );
  }

  const nullProtoOpts = Object.assign(Object.create(null), {
    temperature: 0.2,
  });
  const okAdapter = createOllamaReflexAdapterV1({
    modelId: 'local',
    generationOptions: nullProtoOpts,
    fetchImpl: okFetch(),
    judge,
  });
  const okRes = await okAdapter.run({
    query: 'q',
    context: 'c',
    selectedAtomIds: [],
  });
  assert.equal(okRes.failure, false);

  for (const badJudgment of [revoked, new Date(), new Map(), /re/]) {
    const adapter = createOllamaReflexAdapterV1({
      modelId: 'local',
      fetchImpl: okFetch(),
      judge: () => badJudgment,
    });
    await assert.rejects(
      () => adapter.run({ query: 'q', context: 'c', selectedAtomIds: [] }),
      /Ollama output judge must return an object\./
    );
  }
});
test('createOllamaReflexAdapterV1 rejects stripped WeakRef, FinalizationRegistry, Promise, Web/iterator exotics, credentialed endpoints, and invalid run inputs while preserving cause', async () => {
  const judge = () => ({ failure: false });
  const makeStripped = () => {
    const rejected = Promise.reject(new Error('ignore'));
    rejected.catch(() => {});
    const raw = [
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      Promise.resolve(1),
      rejected,
      new Error('err'),
      new DOMException('dom'),
      new URL('http://localhost:11434'),
      new URLSearchParams('a=1'),
      new AbortController(),
      new AbortController().signal,
      new Blob(['a']),
      new TextEncoder(),
      new TextDecoder(),
      new ReadableStream(),
      new Number(1),
      new String('x'),
      new Boolean(true),
      [][Symbol.iterator](),
      ''[Symbol.iterator](),
      ''.matchAll(/a/g),
      new Map().entries(),
      new Set().values(),
      (function* () {
        yield 1;
      })(),
      ...(typeof process.getBuiltinModule === 'function'
        ? [(async function* () {})()]
        : []),
    ];
    return [
      ...raw.map((item) => Object.setPrototypeOf(item, null)),
      Object.assign(
        Object.setPrototypeOf(new AbortController(), Object.prototype),
        { modelId: 'local', judge }
      ),
      Object.setPrototypeOf(new WeakRef({}), Object.prototype),
      Object.setPrototypeOf(
        new FinalizationRegistry(() => {}),
        Object.prototype
      ),
    ];
  };

  for (const exotic of makeStripped()) {
    assert.throws(
      () => createOllamaReflexAdapterV1(exotic),
      /Ollama adapter options must be an object\./
    );
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'local',
          generationOptions: exotic,
          judge,
        }),
      /Ollama generationOptions must be an object\./
    );
  }

  for (const badEndpoint of [
    'http://user:pass@localhost:11434',
    'http://user@localhost:11434',
    'http://localhost:11434?x=1',
    'http://localhost:11434#frag',
    'http://localhost:11434\0',
  ]) {
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'local',
          endpoint: badEndpoint,
          judge,
        }),
      /valid http\(s\) URL/
    );
  }

  assert.throws(
    () =>
      createOllamaReflexAdapterV1({
        modelId: 'local',
        timeoutMs: -0,
        judge,
      }),
    /timeoutMs/
  );

  const adapter = createOllamaReflexAdapterV1({
    modelId: 'local',
    fetchImpl: okFetch(),
    judge,
  });
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  for (const badInput of [
    null,
    undefined,
    [],
    revoked,
    Object.setPrototypeOf(new WeakRef({}), null),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
  ]) {
    await assert.rejects(
      () => adapter.run(badInput),
      /Ollama run input must be an object\./
    );
  }
  await assert.rejects(
    () => adapter.run({ query: 123, context: 'ctx' }),
    /requires string query and context/
  );
  await assert.rejects(
    () => adapter.run({ query: 'q', context: 'c', instruction: 42 }),
    /instruction must be a string/
  );
  await assert.rejects(
    () => adapter.run({ query: 'q', context: 'c', taskId: 42 }),
    /taskId must be a string/
  );

  // safeErrorMessage handles null-proto thrown errors & preserves cause without crashing.
  const nullProtoThrown = Object.create(null);
  const failingAdapter = createOllamaReflexAdapterV1({
    modelId: 'local',
    fetchImpl: async () => {
      throw nullProtoThrown;
    },
    judge,
  });
  await assert.rejects(
    () => failingAdapter.run({ query: 'q', context: 'c' }),
    (err) => {
      assert.equal(err instanceof Error, true);
      assert.match(
        err.message,
        /Failed to run Ollama model at .*unknown error/
      );
      assert.equal(err.cause, nullProtoThrown);
      return true;
    }
  );
});
