import assert from 'node:assert/strict';
import test from 'node:test';
import { createOllamaReflexAdapterV1 } from '../dist/adapters/ollama.js';

const okJudge = () => ({ failure: false });

test('createOllamaReflexAdapterV1 rejects exotic built-ins, credentials/query/hash endpoints, and malformed optional settings', () => {
  const strippedErr = Object.assign(new Error('x'), {
    modelId: 'llama',
    judge: okJudge,
  });
  Object.setPrototypeOf(strippedErr, null);
  const reparentedDate = Object.assign(new Date(), {
    modelId: 'llama',
    judge: okJudge,
  });
  Object.setPrototypeOf(reparentedDate, Object.prototype);

  assert.throws(
    () => createOllamaReflexAdapterV1(strippedErr),
    /options must be an object/
  );
  assert.throws(
    () => createOllamaReflexAdapterV1(reparentedDate),
    /options must be an object/
  );

  const validOpts = { modelId: 'llama', judge: okJudge };
  const rejected = Promise.reject(new Error('probe'));
  rejected.catch(() => {});
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  for (const bad of [
    Object.assign(Object.setPrototypeOf(new WeakRef({}), null), validOpts),
    Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      validOpts
    ),
    Object.assign(Object.setPrototypeOf(Promise.resolve(), null), validOpts),
    Object.assign(Object.setPrototypeOf(rejected, null), validOpts),
    revoked.proxy,
  ]) {
    assert.throws(
      () => createOllamaReflexAdapterV1(bad),
      /options must be an object/
    );
  }

  for (const badEndpoint of [
    'http://user:pass@localhost:11434',
    'http://localhost:11434?token=secret',
    'http://localhost:11434#frag',
    ' http://localhost:11434 ',
  ]) {
    assert.throws(
      () =>
        createOllamaReflexAdapterV1({
          modelId: 'llama',
          endpoint: badEndpoint,
          judge: okJudge,
        }),
      /endpoint must be a valid http\(s\) URL/
    );
  }

  assert.throws(
    () =>
      createOllamaReflexAdapterV1({
        modelId: 'llama',
        generationOptions: new Date(),
        judge: okJudge,
      }),
    /generationOptions must be an object/
  );
  assert.throws(
    () =>
      createOllamaReflexAdapterV1({
        modelId: 'llama',
        thinking: 'extreme',
        judge: okJudge,
      }),
    /thinking option/
  );
  assert.throws(
    () =>
      createOllamaReflexAdapterV1({
        modelId: 'llama',
        revision: '   ',
        judge: okJudge,
      }),
    /revision must be a non-empty string/
  );
});

test('createOllamaReflexAdapterV1 preserves error cause, guards throwing error getters, and validates run input and judge output', async () => {
  const throwingError = new Error('hidden');
  Object.defineProperty(throwingError, 'message', {
    get() {
      throw new Error('message getter exploded');
    },
  });
  const failingAdapter = createOllamaReflexAdapterV1({
    modelId: 'llama',
    fetchImpl: async () => {
      throw throwingError;
    },
    judge: okJudge,
  });
  await assert.rejects(
    () => failingAdapter.run({ query: 'q', context: 'c', selectedAtomIds: [] }),
    (err) =>
      err instanceof Error &&
      err.cause === throwingError &&
      err.message.includes('unknown error')
  );

  const { proxy: revokedErr, revoke: revokeErr } = Proxy.revocable(
    new Error('revoked'),
    {}
  );
  revokeErr();
  const revokedAdapter = createOllamaReflexAdapterV1({
    modelId: 'llama',
    fetchImpl: async () => {
      throw revokedErr;
    },
    judge: okJudge,
  });
  await assert.rejects(
    () => revokedAdapter.run({ query: 'q', context: 'c', selectedAtomIds: [] }),
    (err) =>
      err instanceof Error &&
      err.cause === revokedErr &&
      err.message.includes('unknown error')
  );

  const badJudgeAdapter = createOllamaReflexAdapterV1({
    modelId: 'llama',
    fetchImpl: async () =>
      new Response(JSON.stringify({ response: 'hello' }), { status: 200 }),
    judge: () => ({ failure: 'not-bool' }),
  });
  await assert.rejects(
    () =>
      badJudgeAdapter.run({ query: 'q', context: 'c', selectedAtomIds: [] }),
    /boolean failure/
  );
  await assert.rejects(
    () => badJudgeAdapter.run(new Date()),
    /input must be an object/
  );
});
