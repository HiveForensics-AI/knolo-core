import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  jaccardFromSets,
  ngramSet,
} from '../dist/quality/similarity.js';

test('ngramSet rejects unsafe n-gram sizes and slices by Unicode code points without splitting surrogate pairs', () => {
  assert.throws(() => ngramSet('hello', Number.MAX_SAFE_INTEGER + 1), RangeError);
  assert.throws(() => ngramSet('hello', 1e30), RangeError);

  // Astral Unicode letters (surrogate pairs in UTF-16) must never be split into lone surrogates.
  const grams = [...ngramSet('a\u{20000}b\u{20001}', 2)];
  assert.deepEqual(grams, ['a\u{20000}', '\u{20000}b', 'b\u{20001}']);
  const hasLoneSurrogate = (str) =>
    /(?:[\uD800-\uDBFF](?![\uDC00-\uDFFF]))|(?:(?<![\uD800-\uDBFF])[\uDC00-\uDFFF])/.test(str);
  for (const gram of grams) {
    assert.equal(hasLoneSurrogate(gram), false);
  }
});

test('jaccardFromSets snapshots Sets via intrinsic slots, supports cross-realm Sets, and rejects fake/shadowed/non-string Sets', () => {
  const crossA = vm.runInNewContext('new Set(["a", "b"])');
  const crossB = vm.runInNewContext('new Set(["b", "c"])');
  assert.equal(jaccardFromSets(crossA, crossB), 1 / 3);

  // Shadowed size/has/values on a genuine Set must be bypassed via intrinsic slots.
  const shadowed = new Set(['a', 'b']);
  Object.defineProperty(shadowed, 'size', { value: 999 });
  shadowed.has = () => false;
  shadowed.values = () => {
    throw new Error('shadowed values must not run');
  };
  assert.equal(jaccardFromSets(shadowed, new Set(['b', 'c'])), 1 / 3);

  // Fake Set prototype and revoked Proxy must fail closed.
  assert.throws(() => jaccardFromSets(Object.create(Set.prototype), new Set()), TypeError);
  const revoked = Proxy.revocable(new Set(['a']), {});
  revoked.revoke();
  assert.throws(() => jaccardFromSets(revoked.proxy, new Set(['a'])), TypeError);

  // Non-string Set elements must be rejected.
  assert.throws(() => jaccardFromSets(new Set([123]), new Set(['123'])), TypeError);
  assert.throws(() => jaccardFromSets(new Set(['a']), new Set([null])), TypeError);
});
