import assert from 'node:assert/strict';
import test from 'node:test';
import { assertProviderCompatible } from '../dist/index.js';

const validProvider = {
  modelId: 'nomic-embed-text',
  async embedQuery() {
    return new Float32Array([1, 0]);
  },
  async embedTexts(texts) {
    return texts.map(() => new Float32Array([1, 0]));
  },
};

test('assertProviderCompatible rejects non-boolean options.enabled values', () => {
  for (const badEnabled of ['true', 'false', 1, 0, null, {}]) {
    assert.throws(
      () =>
        assertProviderCompatible(
          { enabled: badEnabled, queryEmbedding: new Float32Array([1, 0]) },
          validProvider
        ),
      /enabled/i
    );
  }
});

test('assertProviderCompatible rejects non-finite elements in queryEmbedding', () => {
  for (const badVec of [
    new Float32Array([Number.NaN, 1]),
    new Float32Array([Number.POSITIVE_INFINITY, 0]),
    new Float32Array([0, Number.NEGATIVE_INFINITY]),
  ]) {
    assert.throws(
      () => assertProviderCompatible({ enabled: true, queryEmbedding: badVec }),
      /queryEmbedding/i
    );
  }
});

test('assertProviderCompatible rejects array providers and providers missing embedQuery/embedTexts functions', () => {
  const arrayProvider = [];
  arrayProvider.modelId = 'nomic-embed-text';
  arrayProvider.embedQuery = validProvider.embedQuery;
  arrayProvider.embedTexts = validProvider.embedTexts;

  assert.throws(
    () => assertProviderCompatible({ enabled: true }, arrayProvider),
    /EmbeddingProvider/i
  );

  assert.throws(
    () =>
      assertProviderCompatible(
        { enabled: true },
        { modelId: 'nomic-embed-text', embedTexts: validProvider.embedTexts }
      ),
    /embedQuery|EmbeddingProvider/i
  );

  assert.throws(
    () =>
      assertProviderCompatible(
        { enabled: true },
        { modelId: 'nomic-embed-text', embedQuery: validProvider.embedQuery }
      ),
    /embedTexts|EmbeddingProvider/i
  );
});

test('assertProviderCompatible validates options.provider.type and requires own non-empty modelId', () => {
  assert.throws(
    () =>
      assertProviderCompatible(
        { enabled: true, provider: { type: 'openai', modelId: 'nomic-embed-text' } },
        validProvider
      ),
    /provider\.type/i
  );

  assert.throws(
    () =>
      assertProviderCompatible(
        { enabled: true, provider: { type: 'ollama' } },
        validProvider
      ),
    /modelId/i
  );

  assert.throws(
    () =>
      assertProviderCompatible(
        { enabled: true, provider: { type: 'ollama', modelId: undefined } },
        validProvider
      ),
    /modelId/i
  );

  const inheritedProviderCfg = Object.assign(
    Object.create({ type: 'ollama', modelId: 'nomic-embed-text' }),
    {}
  );
  assert.throws(
    () =>
      assertProviderCompatible(
        { enabled: true, provider: inheritedProviderCfg },
        validProvider
      ),
    /plain object/i
  );
});
