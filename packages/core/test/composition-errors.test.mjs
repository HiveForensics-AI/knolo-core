import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPOSITION_CODES, CompositionError } from '../dist/composition/index.js';

test('CompositionError rejects unknown error codes and defines cause with standard Error descriptor', () => {
  for (const badCode of ['UNKNOWN_CODE', '', 'toString', null, undefined, 42]) {
    assert.throws(() => new CompositionError(badCode, 'msg'), RangeError);
  }

  const rootCause = new Error('root failure');
  const err = new CompositionError('COMPOSITION_INVALID', 'bad record', 'members', rootCause);
  assert.equal(err.code, 'COMPOSITION_INVALID');
  assert.equal(err.path, 'members');
  assert.equal(err.cause, rootCause);
  const desc = Object.getOwnPropertyDescriptor(err, 'cause');
  assert.deepEqual(desc, {
    value: rootCause,
    writable: true,
    enumerable: false,
    configurable: true,
  });

  // All declared codes construct cleanly.
  for (const code of COMPOSITION_CODES) {
    assert.equal(new CompositionError(code, 'ok').code, code);
  }
});
