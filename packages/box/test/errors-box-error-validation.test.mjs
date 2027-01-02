import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxError } from '../dist/errors.js';

test('BoxError rejects unknown codes and blank or NUL-byte messages', () => {
  assert.throws(() => new BoxError('BOX_UNKNOWN', 'valid'), RangeError);
  assert.throws(() => new BoxError('BOX_CONFIG', ''), TypeError);
  assert.throws(() => new BoxError('BOX_CONFIG', '   '), TypeError);
  assert.throws(() => new BoxError('BOX_CONFIG', 'bad\0msg'), TypeError);
  const ok = new BoxError('BOX_EXPORT', 'export failed');
  assert.equal(ok.code, 'BOX_EXPORT');
  assert.equal(ok.name, 'BoxError');
});
