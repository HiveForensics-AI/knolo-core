import assert from 'node:assert/strict';
import test from 'node:test';
import { ngramSet } from '../dist/quality/similarity.js';

const LONE_SURROGATE =
  /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;

test('ngramSet rejects unsafe-integer n-gram sizes', () => {
  for (const badN of [2 ** 53, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => ngramSet('hello world', badN), RangeError);
  }
});

test('ngramSet slices by code point so astral letters are never split into lone surrogates', () => {
  const repeated = ngramSet('\u{10348}'.repeat(6), 5);
  assert.deepEqual([...repeated], ['\u{10348}'.repeat(5)]);

  const mixed = ngramSet('a\u{10348}b\u{10348}c', 3);
  assert.deepEqual(
    [...mixed],
    ['a\u{10348}b', '\u{10348}b\u{10348}', 'b\u{10348}c']
  );
  for (const gram of [...repeated, ...mixed]) {
    assert.equal(LONE_SURROGATE.test(gram), false, `lone surrogate in ${gram}`);
  }
});

test('ngramSet keeps ASCII behavior unchanged', () => {
  assert.deepEqual([...ngramSet('hello', 2)], ['he', 'el', 'll', 'lo']);
});
