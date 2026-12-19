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

test('CompositionError defines cause with a null-prototype descriptor immune to Object.prototype.get/set pollution', () => {
  const cause = new Error('root cause');
  const getDesc = Object.create(null);
  getDesc.value = () => 'polluted';
  getDesc.configurable = true;
  getDesc.writable = true;
  Object.defineProperty(Object.prototype, 'get', getDesc);
  const setDesc = Object.create(null);
  setDesc.value = () => {};
  setDesc.configurable = true;
  setDesc.writable = true;
  Object.defineProperty(Object.prototype, 'set', setDesc);
  try {
    const err = new CompositionError(
      COMPOSITION_CODES[0],
      'failed',
      'doc.path',
      cause
    );
    assert.equal(err instanceof CompositionError, true);
    assert.equal(err instanceof Error, true);
    assert.equal(err.cause, cause);
    const desc = Object.getOwnPropertyDescriptor(err, 'cause');
    assert.deepEqual(desc, {
      value: cause,
      writable: true,
      enumerable: false,
      configurable: true,
    });
  } finally {
    delete Object.prototype.get;
    delete Object.prototype.set;
  }
});

test('CompositionError defines own name, code, and path immune to Object.prototype setter pollution', () => {
  const setterCalls = [];
  for (const key of ['name', 'code', 'path']) {
    Object.defineProperty(Object.prototype, key, {
      set(v) {
        setterCalls.push([key, v]);
        throw new Error(`polluted setter invoked for ${key}`);
      },
      get() {
        return `polluted-${key}`;
      },
      configurable: true,
    });
  }
  try {
    const err = new CompositionError(
      'COMPOSITION_INVALID',
      'invalid composition',
      'members[0]'
    );
    assert.equal(setterCalls.length, 0);
    assert.equal(err.name, 'CompositionError');
    assert.equal(err.code, 'COMPOSITION_INVALID');
    assert.equal(err.path, 'members[0]');
    assert.equal(Object.hasOwn(err, 'name'), true);
    assert.equal(Object.hasOwn(err, 'code'), true);
    assert.equal(Object.hasOwn(err, 'path'), true);
  } finally {
    delete Object.prototype.name;
    delete Object.prototype.code;
    delete Object.prototype.path;
  }
});
