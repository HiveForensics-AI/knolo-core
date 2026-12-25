import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfStringTable } from '../dist/compression/vqf1/string_table.js';

test('VqfStringTable rejects non-collection build inputs, non-Uint8Array bytes, and non-string lookups', () => {
  for (const bad of [null, undefined, 'repeated-string', 42, {}]) {
    assert.throws(() => VqfStringTable.build(bad), TypeError);
  }
  for (const bad of [null, undefined, 'abc', [0], new Uint16Array(1)]) {
    assert.throws(() => VqfStringTable.decode(bad), TypeError);
  }
  const table = VqfStringTable.build(['alpha', 'alpha', 'alpha']);
  for (const bad of [null, undefined, 123, {}]) {
    assert.throws(() => table.ordinalOf(bad), TypeError);
    assert.throws(() => table.decodeValue(bad), TypeError);
  }
  assert.throws(() => table.writeValue('alpha', {}), TypeError);
  assert.throws(() => table.readValue({}), TypeError);
  assert.equal(table.ordinalOf('alpha'), 0);
});
