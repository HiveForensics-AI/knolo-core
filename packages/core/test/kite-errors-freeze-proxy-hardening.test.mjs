import assert from 'node:assert/strict';
import test from 'node:test';
import { KITE_CODES, KiteError } from '../dist/kite/errors.js';

test('KITE_CODES is frozen at runtime so callers cannot mutate exported codes', () => {
  assert.equal(Object.isFrozen(KITE_CODES), true);
  assert.throws(() => {
    KITE_CODES.push('FAKE_KITE_CODE');
  }, TypeError);
  assert.equal(KITE_CODES.includes('FAKE_KITE_CODE'), false);
});

test('KiteError rejects unknown, unprintable, and revoked-Proxy codes with RangeError', () => {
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
    'NOT_A_KITE_CODE',
    '',
    null,
    undefined,
    42,
    Object.create(null),
    Symbol('bad-kite-code'),
    {
      toString() {
        throw new Error('hostile toString');
      },
    },
    hostileToStringAndTag,
    revokedCode,
  ];

  for (const badCode of invalidCodes) {
    assert.throws(() => new KiteError(badCode, 'msg'), RangeError);
  }
});

test('KiteError validates message and path types with TypeError', () => {
  for (const badMessage of [
    null,
    undefined,
    123,
    Object.create(null),
    Symbol('msg'),
  ]) {
    assert.throws(
      () => new KiteError('KITE_GRAPH_INVALID', badMessage),
      TypeError
    );
  }

  for (const badPath of [null, 42, {}, [], Symbol('path')]) {
    assert.throws(
      () => new KiteError('KITE_GRAPH_INVALID', 'ok', badPath),
      TypeError
    );
  }
});

test('KiteError defines cause via Object.defineProperty with a null-prototype descriptor', (t) => {
  const rootCause = new Error('underlying failure');
  const spy = t.mock.method(Object, 'defineProperty');

  const err = new KiteError(
    'KITE_GRAPH_INVALID',
    'bad graph',
    'graph',
    rootCause
  );
  assert.equal(err.code, 'KITE_GRAPH_INVALID');
  assert.equal(err.message, 'bad graph');
  assert.equal(err.path, 'graph');

  const causeCall = spy.mock.calls.find(
    (c) => c.arguments[0] === err && c.arguments[1] === 'cause'
  );
  assert.ok(causeCall, 'expected Object.defineProperty call for cause');
  const passedDesc = causeCall.arguments[2];
  assert.equal(Object.getPrototypeOf(passedDesc), null);
  assert.equal(passedDesc.value, rootCause);
  assert.equal(passedDesc.writable, true);
  assert.equal(passedDesc.enumerable, false);
  assert.equal(passedDesc.configurable, true);

  const desc = Object.getOwnPropertyDescriptor(err, 'cause');
  assert.deepEqual(desc, {
    value: rootCause,
    writable: true,
    enumerable: false,
    configurable: true,
  });
});
