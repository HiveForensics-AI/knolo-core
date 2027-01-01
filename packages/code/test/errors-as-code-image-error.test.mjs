import assert from 'node:assert/strict';
import test from 'node:test';
import { asCodeImageError, CodeImageError } from '../dist/errors.js';

test('asCodeImageError preserves original error as cause', () => {
  const original = new Error('boom');
  const err = asCodeImageError(original);
  assert.equal(err instanceof CodeImageError, true);
  assert.equal(err.code, 'CODE_IMAGE_FAILED');
  assert.equal(err.message, 'The code image request failed.');
  assert.equal(err.cause, original);
});
