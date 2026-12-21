import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { jaccardFromSets, ngramSet } from '../dist/quality/similarity.js';

test('jaccardFromSets uses intrinsic Set slots to accept cross-realm Sets and reject forged prototypes or shadowed methods', () => {
  // Forged Set prototype passing instanceof must throw TypeError.
  const forged = Object.create(Set.prototype);
  assert.equal(forged instanceof Set, true);
  assert.throws(() => jaccardFromSets(forged, new Set()), TypeError);
  assert.throws(() => jaccardFromSets(new Set(), forged), TypeError);

  // Cross-realm Sets compute exact Jaccard similarity.
  const crossA = vm.runInNewContext('new Set(["a", "b", "c"])');
  const crossB = vm.runInNewContext('new Set(["b", "c", "d"])');
  assert.equal(crossA instanceof Set, false);
  assert.equal(jaccardFromSets(crossA, crossB), 0.5);

  // Shadowed size/has/Symbol.iterator on genuine Sets cannot forge score > 1 or NaN.
  const sA = new Set(['a', 'b']);
  const sB = new Set(['b', 'c']);
  Object.defineProperty(sA, 'size', { value: 0 });
  Object.defineProperty(sB, 'has', { value: () => true });
  Object.defineProperty(sA, Symbol.iterator, {
    value() {
      throw new Error('custom iterator should not be called');
    },
  });
  assert.equal(jaccardFromSets(sA, sB), 1 / 3);

  // ngramSet rejects unsafe integers and -0.
  assert.throws(() => ngramSet('hello', -0), RangeError);
  assert.throws(
    () => ngramSet('hello', Number.MAX_SAFE_INTEGER + 1),
    RangeError
  );
});
