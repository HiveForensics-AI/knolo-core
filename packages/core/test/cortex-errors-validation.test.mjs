import assert from 'node:assert/strict';
import test from 'node:test';
import { CortexError } from '../dist/cortex/index.js';

test('CortexError rejects blank messages and NUL paths', () => {
  const ok = new CortexError('CORTEX_POLICY_INVALID', 'bad policy', 'policy');
  assert.equal(ok.code, 'CORTEX_POLICY_INVALID');
  assert.equal(ok.path, 'policy');

  assert.throws(
    () => new CortexError('CORTEX_POLICY_INVALID', '   '),
    /non-empty string/
  );
  assert.throws(
    () => new CortexError('CORTEX_POLICY_INVALID', 'bad', 'p\0q'),
    /NUL bytes/
  );
});
