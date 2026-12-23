import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxError } from '../dist/errors.js';

test('BoxError validates code allowlist and string message and locks code/name properties', () => {
  assert.throws(() => new BoxError('BOX_FAKE', 'msg'), TypeError);
  assert.throws(() => new BoxError('', 'msg'), TypeError);
  assert.throws(() => new BoxError('BOX_CONFIG', 123), TypeError);
  assert.throws(() => new BoxError('BOX_CONFIG', Symbol('m')), TypeError);

  const err = new BoxError('BOX_BUSY', 'locked');
  assert.equal(err.code, 'BOX_BUSY');
  assert.equal(err.name, 'BoxError');
  assert.equal(err.message, 'locked');

  assert.throws(() => {
    err.code = 'BOX_CONFIG';
  }, TypeError);
  assert.throws(() => {
    err.name = 'Error';
  }, TypeError);
  assert.equal(err.code, 'BOX_BUSY');
  assert.equal(err.name, 'BoxError');
});
