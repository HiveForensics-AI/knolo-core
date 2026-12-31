import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { exactKeys, isRecord } from '../dist/composition/codec.js';
import { CompositionError } from '../dist/composition/errors.js';

test('isRecord rejects prototype-stripped Errors, cross-realm Errors, arguments, and Promises', () => {
  assert.equal(isRecord({ a: 1 }), true);
  assert.equal(isRecord(Object.create(null)), true);
  assert.equal(isRecord(vm.runInNewContext('({ a: 1 })')), true);
  assert.equal(isRecord(vm.runInNewContext('Object.create(null)')), true);

  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const reprotoError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  const crossError = vm.runInNewContext('new Error("boom")');
  const crossStrippedError = Object.setPrototypeOf(
    vm.runInNewContext('new Error("boom")'),
    null
  );
  const tagSpoofedError = Object.defineProperty(
    Object.setPrototypeOf(new Error('boom'), null),
    Symbol.toStringTag,
    { value: 'Object' }
  );
  const argsObject = (function () {
    return arguments;
  })(1, 2);
  const throwingTag = {
    get [Symbol.toStringTag]() {
      throw new Error('boom');
    },
  };

  for (const bad of [
    strippedError,
    reprotoError,
    crossError,
    crossStrippedError,
    tagSpoofedError,
    argsObject,
    Promise.resolve(1),
    vm.runInNewContext('Promise.resolve(1)'),
    throwingTag,
  ]) {
    assert.equal(isRecord(bad), false);
    assert.throws(
      () => exactKeys(bad, ['a'], 'record'),
      (err) =>
        err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
    );
  }
});
