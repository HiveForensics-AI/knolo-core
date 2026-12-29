import assert from 'node:assert/strict';
import test from 'node:test';

import { matchesMemoryLabels, validateMemoryLabels } from '../dist/index.js';

test('validateMemoryLabels rejects non-array iterables and non-array objects', () => {
  assert.throws(
    () => validateMemoryLabels(new Set(['alpha'])),
    /must be a string or an array of strings/
  );
  assert.throws(
    () => validateMemoryLabels({ 0: 'alpha', length: 1 }),
    /must be a string or an array of strings/
  );
  assert.throws(
    () => validateMemoryLabels(123),
    /must be a string or an array of strings/
  );
});

test('validateMemoryLabels rejects sparse holes and mid-loop array length mutation', () => {
  // eslint-disable-next-line no-sparse-arrays
  const sparse = ['alpha', , 'beta'];
  assert.throws(
    () => validateMemoryLabels(sparse),
    /must not contain sparse holes/
  );

  const mutating = ['alpha', 'beta'];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutating.length = 1;
      return 'alpha';
    },
  });
  assert.throws(
    () => validateMemoryLabels(mutating),
    /length changed during validation/
  );
});

test('validateMemoryLabels ignores forged Symbol.iterator on arrays and preserves normal matching', () => {
  const arr = ['Beta', 'Alpha'];
  Object.defineProperty(arr, Symbol.iterator, {
    value() {
      throw new Error('iterator should not be called');
    },
    configurable: true,
  });
  assert.deepEqual(validateMemoryLabels(arr), ['alpha', 'beta']);
  assert.equal(matchesMemoryLabels(['alpha.sub'], ['alpha']), true);
});
