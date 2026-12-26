import assert from 'node:assert/strict';
import test from 'node:test';
import { CortexError } from '../dist/cortex/errors.js';

test('CortexError defines own name, code, path, and cause via null-prototype descriptors bypassing inherited prototype setters', (t) => {
  const spy = t.mock.method(Object, 'defineProperty');
  const rootCause = new Error('underlying failure');

  class SubCortexError extends CortexError {}
  for (const key of ['name', 'code', 'path', 'cause']) {
    Object.defineProperty(SubCortexError.prototype, key, {
      configurable: true,
      get() {
        return `inherited-${key}`;
      },
      set() {
        throw new Error(`inherited ${key} setter fired`);
      },
    });
  }

  const prevCode = Object.getOwnPropertyDescriptor(CortexError.prototype, 'code');
  const prevPath = Object.getOwnPropertyDescriptor(CortexError.prototype, 'path');
  Object.defineProperty(CortexError.prototype, 'code', {
    configurable: true,
    set() {
      throw new Error('CortexError.prototype.code setter fired');
    },
  });
  Object.defineProperty(CortexError.prototype, 'path', {
    configurable: true,
    set() {
      throw new Error('CortexError.prototype.path setter fired');
    },
  });

  let directErr;
  let subErr;
  try {
    directErr = new CortexError(
      'CORTEX_ROOT_MISMATCH',
      'root mismatch',
      'dossier.stateRoot',
      rootCause
    );
    subErr = new SubCortexError(
      'CORTEX_ROOT_MISMATCH',
      'root mismatch',
      'dossier.stateRoot',
      rootCause
    );
  } finally {
    if (prevCode) {
      Object.defineProperty(CortexError.prototype, 'code', prevCode);
    } else {
      delete CortexError.prototype.code;
    }
    if (prevPath) {
      Object.defineProperty(CortexError.prototype, 'path', prevPath);
    } else {
      delete CortexError.prototype.path;
    }
  }

  for (const err of [directErr, subErr]) {
    assert.equal(err.name, 'CortexError');
    assert.equal(err.code, 'CORTEX_ROOT_MISMATCH');
    assert.equal(err.path, 'dossier.stateRoot');
    assert.equal(err.cause, rootCause);

    for (const [key, value] of Object.entries({
      name: 'CortexError',
      code: 'CORTEX_ROOT_MISMATCH',
      path: 'dossier.stateRoot',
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
