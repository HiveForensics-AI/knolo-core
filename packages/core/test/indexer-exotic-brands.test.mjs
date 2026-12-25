import assert from 'node:assert/strict';
import test from 'node:test';
import { buildIndex } from '../dist/indexer.js';

test('buildIndex skips/rejects exotic built-in block objects', () => {
  const normal = buildIndex([{ id: 0, text: 'alpha beta' }]);
  assert.ok(normal.lexicon.length >= 2);

  const exoticBlock = new Date();
  Object.setPrototypeOf(exoticBlock, Object.prototype);
  exoticBlock.id = 0;
  exoticBlock.text = 'alpha beta';

  assert.throws(() => buildIndex([exoticBlock]));
});
