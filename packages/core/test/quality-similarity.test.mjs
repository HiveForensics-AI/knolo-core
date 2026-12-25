import assert from 'node:assert/strict';
import test from 'node:test';
import { jaccard5, jaccardFromSets, ngramSet } from '../dist/quality/similarity.js';

test('ngramSet rejects invalid n-gram sizes and non-string inputs instead of returning empty or truncated n-grams', () => {
  for (const badN of [0, -1, -5, 2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '3', null]) {
    assert.throws(() => ngramSet('hello world', badN), RangeError);
  }
  for (const badInput of [null, undefined, 123, {}]) {
    assert.throws(() => ngramSet(badInput, 3), TypeError);
  }

  assert.deepEqual([...ngramSet('hello', 2)], ['he', 'el', 'll', 'lo']);
  assert.deepEqual([...ngramSet('hi', 5)], ['hi']);
  assert.deepEqual([...ngramSet('', 5)], []);
  assert.equal(jaccard5('hello world', 'hello world'), 1);
});

test('jaccardFromSets rejects non-Set inputs cleanly', () => {
  assert.throws(() => jaccardFromSets(['a'], new Set(['a'])), TypeError);
  assert.throws(() => jaccardFromSets(new Set(['a']), null), TypeError);
  assert.equal(jaccardFromSets(new Set(), new Set()), 1);
  assert.equal(jaccardFromSets(new Set(['a', 'b']), new Set(['b', 'c'])), 1 / 3);
});
