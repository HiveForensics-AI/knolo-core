import assert from 'node:assert/strict';
import test from 'node:test';
import { assertProviderCompatible } from '../dist/index.js';

const mockProvider = {
  modelId: 'nomic-embed-text',
  async embedQuery() {
    return new Float32Array([1, 0]);
  },
  async embedTexts() {
    return [];
  },
};

test('assertProviderCompatible rejects non-boolean enabled values instead of truthiness coercion', () => {
  const embedding = new Float32Array([1, 0]);

  for (const invalidEnabled of [
    'false',
    'true',
    'yes',
    'no',
    '',
    0,
    1,
    null,
    {},
    [],
  ]) {
    assert.throws(
      () =>
        assertProviderCompatible(
          { enabled: invalidEnabled, queryEmbedding: embedding },
          mockProvider
        ),
      TypeError,
      `expected TypeError for enabled=${JSON.stringify(invalidEnabled)}`
    );
    assert.throws(
      () => assertProviderCompatible({ enabled: invalidEnabled }),
      /semantic\.enabled must be a boolean/i,
      `expected boolean error for enabled=${JSON.stringify(invalidEnabled)}`
    );
  }

  assert.doesNotThrow(() => assertProviderCompatible({ enabled: undefined }));
  assert.doesNotThrow(() => assertProviderCompatible({ enabled: false }));
  assert.doesNotThrow(() =>
    assertProviderCompatible(
      { enabled: true, queryEmbedding: embedding },
      mockProvider
    )
  );
});
