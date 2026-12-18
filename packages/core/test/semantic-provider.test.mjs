import assert from 'node:assert/strict';
import test from 'node:test';
import { assertProviderCompatible, ensureProviderModelId } from '../dist/index.js';

const mockProvider = {
  modelId: 'nomic-embed-text',
  async embedQuery() {
    return new Float32Array([1, 0]);
  },
  async embedTexts() {
    return [];
  },
};

test('assertProviderCompatible rejects blank modelIds, empty/non-Float32Array embeddings, and non-plain options', () => {
  assert.throws(
    () => assertProviderCompatible({ enabled: true, provider: { type: 'ollama', modelId: '' } }, mockProvider),
    /modelId must be a non-empty string/i,
  );
  assert.throws(
    () => assertProviderCompatible({ enabled: true, provider: { type: 'ollama', modelId: '   ' } }, mockProvider),
    /modelId must be a non-empty string/i,
  );
  assert.throws(
    () => assertProviderCompatible({ enabled: true, queryEmbedding: new Float32Array(0) }),
    /non-empty Float32Array/i,
  );
  assert.throws(
    () => assertProviderCompatible({ enabled: true, queryEmbedding: {} }),
    /non-empty Float32Array/i,
  );
  assert.throws(
    () => assertProviderCompatible({ enabled: true }, { ...mockProvider, modelId: '   ' }),
    /non-empty string modelId/i,
  );
  assert.throws(() => assertProviderCompatible(null), TypeError);
  assert.throws(() => assertProviderCompatible(Object.create({ enabled: true })), TypeError);

  // Valid usages continue to succeed.
  assert.doesNotThrow(() => assertProviderCompatible(undefined));
  assert.doesNotThrow(() => assertProviderCompatible({ enabled: false }));
  assert.doesNotThrow(() =>
    assertProviderCompatible({ enabled: true, queryEmbedding: new Float32Array([1, 0]) }),
  );
  assert.doesNotThrow(() =>
    assertProviderCompatible({ enabled: true, provider: { type: 'ollama', modelId: 'nomic-embed-text' } }, mockProvider),
  );
  assert.throws(
    () =>
      assertProviderCompatible({ enabled: true, provider: { type: 'ollama', modelId: 'other-model' } }, mockProvider),
    /model mismatch/i,
  );
});

test('ensureProviderModelId ignores blank, non-string, and prototype-inherited modelIds', () => {
  assert.equal(ensureProviderModelId({ provider: { type: 'ollama', modelId: 'nomic-embed-text' } }), 'nomic-embed-text');
  assert.equal(ensureProviderModelId({ provider: { type: 'ollama', modelId: '   ' } }), undefined);
  assert.equal(ensureProviderModelId({ provider: { type: 'ollama', modelId: 123 } }), undefined);
  assert.equal(
    ensureProviderModelId(Object.create({ provider: { type: 'ollama', modelId: 'inherited-model' } })),
    undefined,
  );
});
