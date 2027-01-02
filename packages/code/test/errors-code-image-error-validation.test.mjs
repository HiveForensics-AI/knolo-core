import assert from 'node:assert/strict';
import test from 'node:test';
import { CodeImageError } from '../dist/errors.js';

test('CodeImageError rejects blank or NUL-byte code and message', () => {
  assert.throws(() => new CodeImageError('', 'valid'), TypeError);
  assert.throws(() => new CodeImageError('   ', 'valid'), TypeError);
  assert.throws(() => new CodeImageError('BAD\0CODE', 'valid'), TypeError);
  assert.throws(() => new CodeImageError('CODE_ERR', ''), TypeError);
  assert.throws(() => new CodeImageError('CODE_ERR', 'bad\0msg'), TypeError);
  const ok = new CodeImageError('CODE_ERR', 'failed');
  assert.equal(ok.code, 'CODE_ERR');
  assert.equal(ok.name, 'CodeImageError');
});
