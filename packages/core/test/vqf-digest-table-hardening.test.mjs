import assert from 'node:assert/strict';
import test from 'node:test';
import { VqfDigestTable } from '../dist/compression/vqf1/digest_table.js';

test('VqfDigestTable rejects non-collection build inputs and non-Uint8Array decode inputs', () => {
  for (const bad of [null, undefined, 'sha256-' + '0'.repeat(64), 123, {}]) {
    assert.throws(() => VqfDigestTable.build(bad), TypeError);
  }
  for (const bad of [null, undefined, 'abc', [0], new Uint16Array(1)]) {
    assert.throws(() => VqfDigestTable.decode(bad), TypeError);
  }
  const d = 'sha256-' + 'a'.repeat(64);
  const table = VqfDigestTable.build([d]);
  assert.equal(VqfDigestTable.decode(table.encode()).digestAt(0), d);
});
