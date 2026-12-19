import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { CortexError } from '../dist/cortex/index.js';
import { KiteError } from '../dist/kite/index.js';

const standardCause = Object.getOwnPropertyDescriptor(
  new Error('standard', { cause: new Error('root') }),
  'cause'
);

const classes = [
  {
    name: 'CortexError',
    make: (cause, given = true) =>
      given
        ? new CortexError('CORTEX_ROOT_MISMATCH', 'message', 'path', cause)
        : new CortexError('CORTEX_ROOT_MISMATCH', 'message', 'path'),
    code: 'CORTEX_ROOT_MISMATCH',
  },
  {
    name: 'KiteError',
    make: (cause, given = true) =>
      given
        ? new KiteError('KITE_GRAPH_INVALID', 'message', 'path', cause)
        : new KiteError('KITE_GRAPH_INVALID', 'message', 'path'),
    code: 'KITE_GRAPH_INVALID',
  },
];

// Runs source as non-strict (sloppy) script code, as a consumer written without
// modules or 'use strict' would.
function runNonStrict(source, error) {
  return vm.runInNewContext(source, { error });
}

for (const { name, make, code } of classes) {
  test(`${name} defines cause with the descriptor of a standard Error cause`, () => {
    const root = new Error('root failure');
    const error = make(root);
    assert.equal(error.cause, root);
    const descriptor = Object.getOwnPropertyDescriptor(error, 'cause');
    assert.deepEqual(descriptor, {
      value: root,
      writable: standardCause.writable,
      enumerable: standardCause.enumerable,
      configurable: standardCause.configurable,
    });
    assert.equal(descriptor.enumerable, false);
    assert.equal(Object.keys(error).includes('cause'), false);
  });

  test(`${name} cause can be reassigned like a standard Error cause`, () => {
    const error = make('first');
    error.cause = 'second';
    assert.equal(error.cause, 'second');
  });

  test(`${name} cause can be deleted with the delete operator like a standard Error cause`, () => {
    const error = make('first');
    assert.equal(delete error.cause, true);
    assert.equal(Object.hasOwn(error, 'cause'), false);
  });

  test(`${name} cause can be deleted with Reflect.deleteProperty like a standard Error cause`, () => {
    const error = make('first');
    assert.equal(Reflect.deleteProperty(error, 'cause'), true);
    assert.equal(Object.hasOwn(error, 'cause'), false);
  });

  test(`${name} cause can be redefined with a value-only Object.defineProperty call`, () => {
    const error = make('first');
    Object.defineProperty(error, 'cause', { value: 'redefined' });
    assert.equal(error.cause, 'redefined');
  });

  test(`${name} cause can be made enumerable with Object.defineProperty, which needs a configurable cause`, () => {
    const error = make('first');
    Object.defineProperty(error, 'cause', { enumerable: true });
    assert.deepEqual(Object.getOwnPropertyDescriptor(error, 'cause'), {
      value: 'first',
      writable: true,
      enumerable: true,
      configurable: true,
    });
    assert.equal(Object.keys(error).includes('cause'), true);
    Object.defineProperty(error, 'cause', {
      get() {
        return 'accessor';
      },
      configurable: true,
    });
    assert.equal(error.cause, 'accessor');
  });

  test(`${name} cause can be reassigned in non-strict consumer code like a standard Error cause`, () => {
    const error = make('first');
    runNonStrict("error.cause = 'second';", error);
    assert.equal(error.cause, 'second');
  });

  test(`${name} cause can be deleted in non-strict consumer code like a standard Error cause`, () => {
    const error = make('first');
    assert.equal(runNonStrict('delete error.cause;', error), true);
    assert.equal(Object.hasOwn(error, 'cause'), false);
  });

  test(`${name} keeps its code, path, name and message, and adds no cause when none is given`, () => {
    const error = make(undefined, false);
    assert.equal(error.name, name);
    assert.equal(error.message, 'message');
    assert.equal(error.code, code);
    assert.equal(error.path, 'path');
    assert.equal(error instanceof Error, true);
    assert.equal(Object.hasOwn(error, 'cause'), false);
    const explicitUndefined = make(undefined);
    assert.equal(Object.hasOwn(explicitUndefined, 'cause'), false);
    const nullCause = make(null);
    assert.equal(Object.hasOwn(nullCause, 'cause'), true);
    assert.equal(nullCause.cause, null);
  });
}
