import assert from 'node:assert/strict';
import test from 'node:test';
import { CompositionError } from '../dist/composition/index.js';

test('CompositionError rejects NUL bytes in message while accepting valid messages', () => {
  const valid = new CompositionError(
    'COMPOSITION_INVALID',
    'member digest mismatch',
    'members[0]'
  );
  assert.equal(valid.message, 'member digest mismatch');

  assert.throws(
    () => new CompositionError('COMPOSITION_INVALID', 'bad\0message'),
    (error) => error instanceof TypeError && /NUL bytes/.test(error.message)
  );
  assert.throws(
    () => new CompositionError('COMPOSITION_INVALID', '\0'),
    (error) => error instanceof TypeError && /NUL bytes/.test(error.message)
  );
});
