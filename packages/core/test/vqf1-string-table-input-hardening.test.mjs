import assert from 'node:assert/strict';
import test from 'node:test';

import { VqfStringTable } from '../dist/compression/vqf1/string_table.js';

test('VqfStringTable.build rejects string, non-iterable, and sparse array inputs', () => {
  assert.throws(() => VqfStringTable.build('abc'), TypeError);
  assert.throws(() => VqfStringTable.build(null), TypeError);
  assert.throws(() => VqfStringTable.build(123), TypeError);
  const sparse = ['a', , 'b'];
  assert.throws(() => VqfStringTable.build(sparse), TypeError);
});
