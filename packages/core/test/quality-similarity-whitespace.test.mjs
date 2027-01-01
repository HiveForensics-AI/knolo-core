import assert from 'node:assert/strict';
import test from 'node:test';
import { jaccard5, ngramSet } from '../dist/quality/similarity.js';

test('ngramSet returns empty set for whitespace-only or punctuation-only strings', () => {
  assert.deepEqual([...ngramSet('   ', 5)], []);
  assert.deepEqual([...ngramSet('!!!???...', 5)], []);
  assert.deepEqual(
    [...ngramSet(' hello.', 2)],
    [' h', 'he', 'el', 'll', 'lo', 'o ']
  );
  assert.equal(jaccard5('!!!', 'hello world'), 0);
});
