import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePhrases } from '../dist/tokenize.js';

test('parsePhrases ignores whitespace-only quoted phrases', () => {
  assert.deepEqual(parsePhrases('""'), []);
  assert.deepEqual(parsePhrases('"   "'), []);
  assert.deepEqual(parsePhrases('\u201c\t\n \u201d'), []);
  assert.deepEqual(parsePhrases('"   " "hello   world" "\u00a0"'), [['hello', 'world']]);
});
