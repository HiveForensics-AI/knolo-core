import assert from 'node:assert/strict';
import test from 'node:test';
import { normalize, parsePhrases, tokenize } from '../dist/tokenize.js';

test('tokenize module validates string inputs and skips whitespace-only quoted phrases', () => {
  for (const bad of [null, undefined, 123, {}, []]) {
    assert.throws(() => normalize(bad), TypeError);
    assert.throws(() => tokenize(bad), TypeError);
    assert.throws(() => parsePhrases(bad), TypeError);
  }

  // Whitespace-only quotes previously emitted [[""]]
  assert.deepEqual(parsePhrases('"   "'), []);
  assert.deepEqual(parsePhrases('"hello   world" "   " "foo"'), [
    ['hello', 'world'],
    ['foo'],
  ]);
  assert.equal(normalize('Café!'), 'cafe ');
});
