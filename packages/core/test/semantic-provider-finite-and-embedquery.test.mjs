import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { assertProviderCompatible } from '../dist/index.js';

test('assertProviderCompatible rejects non-finite Float32Array queryEmbedding values including cross-realm views', () => {
  for (const bad of [
    new Float32Array([Number.NaN, 1]),
    new Float32Array([1, Number.POSITIVE_INFINITY]),
    new Float32Array([Number.NEGATIVE_INFINITY, 0]),
    vm.runInNewContext('new Float32Array([0.5, NaN])'),
  ]) {
    assert.throws(
      () => assertProviderCompatible({ enabled: true, queryEmbedding: bad }),
      /non-empty Float32Array/i
    );
  }

  // Subarray slicing only the finite middle segment still passes.
  const backing = new Float32Array([
    Number.NaN,
    0.5,
    -0.25,
    Number.POSITIVE_INFINITY,
  ]);
  assert.doesNotThrow(() =>
    assertProviderCompatible({
      enabled: true,
      queryEmbedding: backing.subarray(1, 3),
    })
  );
});

test('assertProviderCompatible requires embedQuery function on EmbeddingProvider when queryEmbedding is absent', () => {
  assert.throws(
    () =>
      assertProviderCompatible(
        { enabled: true },
        { modelId: 'nomic-embed-text' }
      ),
    /embedQuery function/i
  );
  assert.throws(
    () =>
      assertProviderCompatible(
        { enabled: true },
        { modelId: 'nomic-embed-text', embedQuery: 'not-a-function' }
      ),
    /embedQuery function/i
  );

  // Valid provider with embedQuery succeeds.
  assert.doesNotThrow(() =>
    assertProviderCompatible(
      { enabled: true },
      {
        modelId: 'nomic-embed-text',
        async embedQuery() {
          return new Float32Array([1, 0]);
        },
        async embedTexts() {
          return [];
        },
      }
    )
  );
});
