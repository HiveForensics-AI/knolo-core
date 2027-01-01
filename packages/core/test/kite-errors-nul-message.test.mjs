import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/errors.js';

test('KiteError rejects NUL bytes in message while preserving valid error construction', () => {
  const ok = new KiteError('KITE_RULES_INVALID', 'missing rule', 'rules[0]');
  assert.equal(ok.message, 'missing rule');
  assert.equal(ok.path, 'rules[0]');

  assert.throws(
    () => new KiteError('KITE_RULES_INVALID', 'bad\0message'),
    (error) => error instanceof TypeError && /NUL bytes/.test(error.message)
  );
  assert.throws(
    () => new KiteError('KITE_RULES_INVALID', '\0'),
    (error) => error instanceof TypeError && /NUL bytes/.test(error.message)
  );
});
