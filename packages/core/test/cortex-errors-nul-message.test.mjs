import assert from 'node:assert/strict';
import test from 'node:test';
import { CortexError } from '../dist/cortex/errors.js';

test('CortexError rejects NUL bytes in message while accepting valid messages', () => {
  const ok = new CortexError('CORTEX_TRACE_INVALID', 'missing round', 'rounds[0]');
  assert.equal(ok.message, 'missing round');
  assert.equal(ok.path, 'rounds[0]');

  assert.throws(
    () => new CortexError('CORTEX_TRACE_INVALID', 'bad\0message'),
    (error) => error instanceof TypeError && /NUL bytes/.test(error.message)
  );
  assert.throws(
    () => new CortexError('CORTEX_TRACE_INVALID', '\0'),
    (error) => error instanceof TypeError && /NUL bytes/.test(error.message)
  );
});
