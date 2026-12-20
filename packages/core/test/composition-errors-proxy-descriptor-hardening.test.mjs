import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMPOSITION_CODES,
  CompositionError,
} from '../dist/composition/errors.js';

test('CompositionError rejects revoked Proxy and hostile unprintable codes with RangeError', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();

  assert.throws(
    () => new CompositionError(proxy, 'bad code'),
    (err) =>
      err instanceof RangeError &&
      err.message === 'Unknown CompositionError code: [unprintable].'
  );

  const hostile = {
    [Symbol.toPrimitive]() {
      throw new Error('toPrimitive failed');
    },
    get [Symbol.toStringTag]() {
      throw new Error('toStringTag failed');
    },
  };

  assert.throws(
    () => new CompositionError(hostile, 'bad code'),
    (err) =>
      err instanceof RangeError &&
      err.message === 'Unknown CompositionError code: [unprintable].'
  );
});

test('CompositionError defines cause via Object.defineProperty with a null-prototype descriptor', (t) => {
  const cause = new Error('root cause');
  const spy = t.mock.method(Object, 'defineProperty');

  const err = new CompositionError(
    COMPOSITION_CODES[0],
    'failed',
    'doc.path',
    cause
  );
  assert.equal(err instanceof CompositionError, true);
  assert.equal(err instanceof Error, true);
  assert.equal(err.cause, cause);

  const causeCall = spy.mock.calls.find(
    (c) => c.arguments[0] === err && c.arguments[1] === 'cause'
  );
  assert.ok(causeCall, 'expected Object.defineProperty call for cause');
  const passedDesc = causeCall.arguments[2];
  assert.equal(Object.getPrototypeOf(passedDesc), null);
  assert.equal(passedDesc.value, cause);
  assert.equal(passedDesc.writable, true);
  assert.equal(passedDesc.enumerable, false);
  assert.equal(passedDesc.configurable, true);

  const desc = Object.getOwnPropertyDescriptor(err, 'cause');
  assert.deepEqual(desc, {
    value: cause,
    writable: true,
    enumerable: false,
    configurable: true,
  });
});

test('CompositionError defines own name, code, and path via Object.defineProperty with null-prototype descriptors', (t) => {
  const spy = t.mock.method(Object, 'defineProperty');

  const err = new CompositionError(
    'COMPOSITION_INVALID',
    'invalid composition',
    'members[0]'
  );
  assert.equal(err.name, 'CompositionError');
  assert.equal(err.code, 'COMPOSITION_INVALID');
  assert.equal(err.path, 'members[0]');

  const expected = {
    name: 'CompositionError',
    code: 'COMPOSITION_INVALID',
    path: 'members[0]',
  };
  for (const [key, value] of Object.entries(expected)) {
    const call = spy.mock.calls.find(
      (c) => c.arguments[0] === err && c.arguments[1] === key
    );
    assert.ok(call, `expected Object.defineProperty call for ${key}`);
    const passedDesc = call.arguments[2];
    assert.equal(Object.getPrototypeOf(passedDesc), null);
    assert.equal(passedDesc.value, value);
    assert.equal(passedDesc.writable, true);
    assert.equal(passedDesc.enumerable, true);
    assert.equal(passedDesc.configurable, true);

    assert.equal(Object.hasOwn(err, key), true);
    assert.deepEqual(Object.getOwnPropertyDescriptor(err, key), {
      value,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
});
