import assert from 'node:assert/strict';
import test from 'node:test';
import { jaccardFromSets, ngramSet } from '../dist/quality/similarity.js';

test('ngramSet slices Unicode code points without splitting astral surrogate pairs', () => {
  // '𠮷' (U+20BB7) is a CJK Extension B letter preserved by normalize(); UTF-16 slicing split it into lone surrogates.
  const grams = [...ngramSet('𠮷野家', 2)];
  assert.deepEqual(grams, ['𠮷野', '野家']);
  for (const gram of grams) {
    assert.equal(gram.isWellFormed(), true);
  }

  // Length check uses code points, not UTF-16 code units ('𠮷野' is 2 code points, 3 UTF-16 code units).
  assert.deepEqual([...ngramSet('𠮷野', 3)], ['𠮷野']);
});

test('jaccardFromSets rejects non-string Set elements and uses Set.prototype.forEach directly', () => {
  for (const bad of [1, null, undefined, {}, Symbol('x')]) {
    assert.throws(
      () => jaccardFromSets(new Set(['a', bad]), new Set(['a'])),
      TypeError
    );
    assert.throws(
      () => jaccardFromSets(new Set(['a']), new Set([bad])),
      TypeError
    );
  }

  // Shadowed forEach on genuine Set instances is bypassed via captured intrinsic Set.prototype.forEach.
  const sA = new Set(['alpha', 'beta']);
  const sB = new Set(['beta', 'gamma']);
  Object.defineProperty(sA, 'forEach', {
    value() {
      throw new Error('shadowed forEach must not run');
    },
  });
  assert.equal(jaccardFromSets(sA, sB), 1 / 3);
});
