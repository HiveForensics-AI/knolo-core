import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/errors.js';

test('KiteError defines own name, code, path, and cause via null-prototype descriptors bypassing inherited prototype setters', (t) => {
  const spy = t.mock.method(Object, 'defineProperty');
  const rootCause = new Error('underlying failure');

  class SubKiteError extends KiteError {}
  for (const key of ['name', 'code', 'path', 'cause']) {
    Object.defineProperty(SubKiteError.prototype, key, {
      configurable: true,
      get() {
        return `inherited-${key}`;
      },
      set() {
        throw new Error(`inherited ${key} setter fired`);
      },
    });
  }

  const prevCode = Object.getOwnPropertyDescriptor(KiteError.prototype, 'code');
  const prevPath = Object.getOwnPropertyDescriptor(KiteError.prototype, 'path');
  Object.defineProperty(KiteError.prototype, 'code', {
    configurable: true,
    set() {
      throw new Error('KiteError.prototype.code setter fired');
    },
  });
  Object.defineProperty(KiteError.prototype, 'path', {
    configurable: true,
    set() {
      throw new Error('KiteError.prototype.path setter fired');
    },
  });

  let directErr;
  let subErr;
  try {
    directErr = new KiteError(
      'KITE_GRAPH_INVALID',
      'graph invalid',
      'world.obligations[0]',
      rootCause
    );
    subErr = new SubKiteError(
      'KITE_GRAPH_INVALID',
      'graph invalid',
      'world.obligations[0]',
      rootCause
    );
  } finally {
    if (prevCode) {
      Object.defineProperty(KiteError.prototype, 'code', prevCode);
    } else {
      delete KiteError.prototype.code;
    }
    if (prevPath) {
      Object.defineProperty(KiteError.prototype, 'path', prevPath);
    } else {
      delete KiteError.prototype.path;
    }
  }

  for (const err of [directErr, subErr]) {
    assert.equal(err.name, 'KiteError');
    assert.equal(err.code, 'KITE_GRAPH_INVALID');
    assert.equal(err.path, 'world.obligations[0]');
    assert.equal(err.cause, rootCause);

    for (const [key, value] of Object.entries({
      name: 'KiteError',
      code: 'KITE_GRAPH_INVALID',
      path: 'world.obligations[0]',
    })) {
      const call = spy.mock.calls.find(
        (c) => c.arguments[0] === err && c.arguments[1] === key
      );
      assert.ok(call, `expected Object.defineProperty call for ${key}`);
      assert.equal(Object.getPrototypeOf(call.arguments[2]), null);
      assert.deepEqual(Object.getOwnPropertyDescriptor(err, key), {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }

    const causeCall = spy.mock.calls.find(
      (c) => c.arguments[0] === err && c.arguments[1] === 'cause'
    );
    assert.ok(causeCall, 'expected Object.defineProperty call for cause');
    assert.equal(Object.getPrototypeOf(causeCall.arguments[2]), null);
    assert.deepEqual(Object.getOwnPropertyDescriptor(err, 'cause'), {
      value: rootCause,
      writable: true,
      enumerable: false,
      configurable: true,
    });
  }
});
