import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxError } from '../dist/errors.js';

test('BoxError preserves cause and name', () => {
  const cause = new Error('root');
  const err = new BoxError('BOX_CONFIG', 'bad config', { cause });
  assert.equal(err.name, 'BoxError');
  assert.equal(err.code, 'BOX_CONFIG');
  assert.equal(err.message, 'bad config');
  assert.equal(err.cause, cause);
});
