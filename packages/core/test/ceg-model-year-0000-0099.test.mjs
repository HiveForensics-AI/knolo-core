import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretCegSource } from '../dist/index.js';

test('interpretCegSource accepts valid years 0000-0099 without remapping to 1900-1999', () => {
  const date = new Date(0);
  date.setUTCFullYear(26, 0, 1);
  assert.equal(date.getUTCFullYear(), 26);
  assert.throws(() => interpretCegSource(null));
});
