import assert from 'node:assert/strict';
import test from 'node:test';
import { CORTEX_CODES, CortexError } from '../dist/cortex/errors.js';

test('CORTEX_CODES is frozen at runtime so callers cannot mutate exported codes', () => {
  assert.equal(Object.isFrozen(CORTEX_CODES), true);
  assert.throws(() => {
    CORTEX_CODES.push('FAKE_CORTEX_CODE');
  }, TypeError);
  assert.equal(CORTEX_CODES.includes('FAKE_CORTEX_CODE'), false);
});

test('CortexError rejects unknown, unprintable, and revoked-Proxy codes with RangeError', () => {
  const { proxy: revokedCode, revoke } = Proxy.revocable({}, {});
  revoke();

  const hostileToStringAndTag = {
    toString() {
      throw new Error('hostile toString');
    },
    get [Symbol.toStringTag]() {
      throw new Error('hostile toStringTag');
    },
  };

  const invalidCodes = [
    'NOT_A_CORTEX_CODE',
    '',
    null,
    undefined,
    42,
    Object.create(null),
    Symbol('bad-cortex-code'),
    {
      toString() {
        throw new Error('hostile toString');
      },
    },
    hostileToStringAndTag,
    revokedCode,
  ];

  for (const badCode of invalidCodes) {
    assert.throws(() => new CortexError(badCode, 'msg'), RangeError);
  }
});

test('CortexError validates message and path types with TypeError', () => {
  for (const badMessage of [
    null,
    undefined,
    123,
    Object.create(null),
    Symbol('msg'),
  ]) {
    assert.throws(
      () => new CortexError('CORTEX_TRACE_INVALID', badMessage),
      TypeError
    );
  }

  for (const badPath of [null, 42, {}, [], Symbol('path')]) {
    assert.throws(
      () => new CortexError('CORTEX_TRACE_INVALID', 'ok', badPath),
      TypeError
    );
  }
});

test('CortexError defines cause with a null-prototype descriptor immune to Object.prototype.get pollution', () => {
  const rootCause = new Error('underlying failure');
  Object.defineProperty(Object.prototype, 'get', {
    value: () => 'polluted-getter',
    configurable: true,
    writable: true,
  });
  try {
    const err = new CortexError(
      'CORTEX_ROOT_MISMATCH',
      'mismatch',
      'root',
      rootCause
    );
    assert.equal(err.code, 'CORTEX_ROOT_MISMATCH');
    assert.equal(err.message, 'mismatch');
    assert.equal(err.path, 'root');
    const desc = Object.getOwnPropertyDescriptor(err, 'cause');
    assert.deepEqual(desc, {
      value: rootCause,
      writable: true,
      enumerable: false,
      configurable: true,
    });
  } finally {
    delete Object.prototype.get;
  }
});
