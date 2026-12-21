import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { jaccardFromSets } from '../dist/quality/similarity.js';

test('jaccardFromSets accepts cross-realm Set instances via intrinsic Set slots', () => {
  const crossA = vm.runInNewContext('new Set(["a", "b"])');
  const crossB = vm.runInNewContext('new Set(["b", "c"])');
  const crossEmpty = vm.runInNewContext('new Set()');

  assert.equal(jaccardFromSets(crossA, crossB), 1 / 3);
  assert.equal(jaccardFromSets(crossA, new Set(['a', 'b'])), 1);
  assert.equal(jaccardFromSets(crossEmpty, crossEmpty), 1);
  assert.equal(jaccardFromSets(crossEmpty, new Set()), 1);
});

test('jaccardFromSets rejects prototype-spoofed Set objects and ignores shadowed Set properties', () => {
  const spoofed = Object.create(Set.prototype);
  assert.throws(() => jaccardFromSets(spoofed, new Set(['a'])), TypeError);
  assert.throws(() => jaccardFromSets(new Set(['a']), spoofed), TypeError);

  const realA = new Set(['a', 'b']);
  const realB = new Set(['b', 'c']);
  Object.defineProperty(realA, 'size', { value: 999, configurable: true });
  Object.defineProperty(realA, Symbol.iterator, {
    value() {
      throw new Error('shadowed iterator must not run');
    },
    configurable: true,
  });
  Object.defineProperty(realB, 'has', {
    value() {
      return true;
    },
    configurable: true,
  });
  Object.defineProperty(realB, 'size', { value: 0, configurable: true });

  assert.equal(jaccardFromSets(realA, realB), 1 / 3);
});
