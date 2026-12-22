import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfDigestTable } from '../dist/compression/vqf1/digest_table.js';

test('VqfDigestTable.build rejects strings, non-iterables, and sparse arrays', () => {
  const valid = 'sha256-' + 'a'.repeat(64);
  assert.throws(() => VqfDigestTable.build(null), TypeError);
  assert.throws(() => VqfDigestTable.build(valid), TypeError);

  const sparse = new Array(2);
  sparse[0] = valid;
  assert.throws(() => VqfDigestTable.build(sparse), TypeError);

  const table = VqfDigestTable.build([valid]);
  assert.equal(table.count, 1);
  assert.equal(table.digestAt(0), valid);
});
