import assert from 'node:assert/strict';
import test from 'node:test';

import { maskOf, redundancy, tokenJaccard } from '../src/selector.mjs';

test('selector helpers validate input types cleanly', () => {
  assert.equal(maskOf(['a'], null), 0);
  assert.equal(maskOf('abc', ['a']), 0);
  assert.throws(() => tokenJaccard(null, new Set()), TypeError);
  assert.throws(() => redundancy(null), TypeError);
});
