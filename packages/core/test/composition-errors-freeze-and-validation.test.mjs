import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPOSITION_CODES, CompositionError } from '../dist/composition/index.js';

test('COMPOSITION_CODES is frozen at runtime so callers cannot mutate exported codes', () => {
  assert.equal(Object.isFrozen(COMPOSITION_CODES), true);
  assert.throws(() => {
    COMPOSITION_CODES.push('FAKE_CODE');
  }, TypeError);
  assert.equal(COMPOSITION_CODES.includes('FAKE_CODE'), false);
});

test('CompositionError throws RangeError for unprintable codes and validates message and path types', () => {
  const unprintableCodes = [
    Object.create(null),
    Symbol('bad-code'),
    {
      toString() {
        throw new Error('hostile toString');
      },
    },
  ];
  for (const badCode of unprintableCodes) {
    assert.throws(() => new CompositionError(badCode, 'msg'), RangeError);
  }

  for (const badMessage of [null, undefined, 123, Object.create(null), Symbol('msg')]) {
    assert.throws(() => new CompositionError('COMPOSITION_INVALID', badMessage), TypeError);
  }

  for (const badPath of [null, 42, {}, []]) {
    assert.throws(() => new CompositionError('COMPOSITION_INVALID', 'ok', badPath), TypeError);
  }
});
