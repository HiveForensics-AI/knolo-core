import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeCategories } from '../bin/registry/categories.mjs';

test('normalizeCategories ignores reparented exotic built-in options objects', () => {
  const exotic = new Date();
  Object.setPrototypeOf(exotic, Object.prototype);
  exotic.min = 5;
  exotic.max = 5;

  assert.deepEqual(normalizeCategories(['coding'], exotic), ['coding']);

  const exoticMap = new Map();
  Object.setPrototypeOf(exoticMap, null);
  exoticMap.min = -1;
  assert.deepEqual(normalizeCategories(['math'], exoticMap), ['math']);
});
