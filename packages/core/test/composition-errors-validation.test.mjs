import assert from 'node:assert/strict';
import test from 'node:test';
import { CompositionError } from '../dist/composition/index.js';

test('CompositionError rejects blank messages and NUL paths', () => {
  const ok = new CompositionError('COMPOSITION_INVALID', 'bad member', 'members[0]');
  assert.equal(ok.code, 'COMPOSITION_INVALID');
  assert.equal(ok.path, 'members[0]');

  assert.throws(
    () => new CompositionError('COMPOSITION_INVALID', '   '),
    /non-empty string/
  );
  assert.throws(
    () => new CompositionError('COMPOSITION_INVALID', 'bad', 'a\0b'),
    /NUL bytes/
  );
});
