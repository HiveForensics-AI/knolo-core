import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesMemoryLabels, validateMemoryLabels } from '../dist/index.js';

test('validateMemoryLabels and matchesMemoryLabels reject non-array inputs and sparse arrays even under Array.prototype pollution', () => {
  for (const bad of [42, true, {}, new Set(['alpha'])]) {
    assert.throws(
      () => validateMemoryLabels(bad),
      /Memory labels must be a string or an array of strings/
    );
    assert.throws(
      () => matchesMemoryLabels(['alpha'], bad),
      /Memory labels must be a string or an array of strings/
    );
  }

  const sparse = ['alpha'];
  sparse.length = 2;
  assert.throws(
    () => validateMemoryLabels(sparse),
    /Memory labels must be strings/
  );

  Object.defineProperty(Array.prototype, '1', {
    value: 'injected',
    configurable: true,
    writable: true,
  });
  try {
    assert.throws(
      () => validateMemoryLabels(sparse),
      /Memory labels must be strings/
    );
    assert.throws(
      () => matchesMemoryLabels(['injected'], sparse),
      /Memory labels must be strings/
    );
  } finally {
    delete Array.prototype[1];
  }
});
