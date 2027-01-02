import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/errors.js';

test('KiteError rejects blank, NUL-corrupted, and lone-surrogate messages and paths while preserving valid astral Unicode', () => {
  for (const badMessage of [
    '',
    '   ',
    '\t\n',
    'bad\u0000msg',
    'bad\ud800msg',
    'bad\udc00msg',
  ]) {
    assert.throws(
      () => new KiteError('KITE_RULES_INVALID', badMessage),
      TypeError
    );
  }

  for (const badPath of ['bad\u0000path', 'rules.\ud800', 'rules.\udc00']) {
    assert.throws(
      () => new KiteError('KITE_RULES_INVALID', 'valid message', badPath),
      TypeError
    );
  }

  const ok = new KiteError(
    'KITE_RULES_INVALID',
    'Rule check failed \ud83d\ude80',
    'rules.support'
  );
  assert.equal(ok.code, 'KITE_RULES_INVALID');
  assert.equal(ok.path, 'rules.support');
  const emptyPathOk = new KiteError(
    'KITE_RULES_INVALID',
    'Rule check failed',
    ''
  );
  assert.equal(emptyPathOk.path, '');
});
