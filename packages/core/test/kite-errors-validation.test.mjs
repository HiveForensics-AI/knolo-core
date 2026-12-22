import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/index.js';

test('KiteError rejects blank messages and NUL paths', () => {
  const ok = new KiteError('KITE_CONTRACT_INVALID', 'bad contract', 'contract');
  assert.equal(ok.code, 'KITE_CONTRACT_INVALID');
  assert.equal(ok.path, 'contract');

  assert.throws(
    () => new KiteError('KITE_CONTRACT_INVALID', '   '),
    /non-empty string/
  );
  assert.throws(
    () => new KiteError('KITE_CONTRACT_INVALID', 'bad', 'c\0x'),
    /NUL bytes/
  );
});
