import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  exactKeys,
  isRecord,
  validRelativePath,
} from '../dist/composition/codec.js';
import { CompositionError } from '../dist/composition/errors.js';

test('isRecord rejects uncloneable prototype-stripped Errors with spoofed own Symbol.toStringTag', () => {
  const uncloneableError = Object.defineProperty(
    Object.setPrototypeOf(new Error('boom', { cause: () => {} }), null),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const uncloneableObjectProtoError = Object.defineProperty(
    Object.setPrototypeOf(
      new Error('boom', { cause: () => {} }),
      Object.prototype
    ),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const crossUncloneableError = Object.defineProperty(
    Object.setPrototypeOf(
      vm.runInNewContext('new Error("boom", { cause: () => {} })'),
      null
    ),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );

  for (const bad of [
    uncloneableError,
    uncloneableObjectProtoError,
    crossUncloneableError,
  ]) {
    assert.equal(isRecord(bad), false);
    assert.throws(
      () => exactKeys(bad, ['message'], 'record'),
      (err) =>
        err instanceof CompositionError && err.code === 'COMPOSITION_INVALID'
    );
  }
});

test('isRecord rejects Errors and objects with inherited Symbol.toStringTag and prototype-stripped URL/URLSearchParams', () => {
  const tagProto = Object.create(null, {
    [Symbol.toStringTag]: { value: 'Object', configurable: true },
  });
  const inheritedTagError = Object.setPrototypeOf(new Error('boom'), tagProto);
  const crossInheritedTagError = Object.setPrototypeOf(
    vm.runInNewContext('new Error("boom")'),
    tagProto
  );
  const strippedUrlNull = Object.setPrototypeOf(
    new URL('https://example.test'),
    null
  );
  const strippedUrlObj = Object.setPrototypeOf(
    new URL('https://example.test'),
    Object.prototype
  );
  const strippedParamsNull = Object.setPrototypeOf(
    new URLSearchParams('a=1'),
    null
  );
  const strippedParamsObj = Object.setPrototypeOf(
    new URLSearchParams('a=1'),
    Object.prototype
  );

  for (const bad of [
    inheritedTagError,
    crossInheritedTagError,
    strippedUrlNull,
    strippedUrlObj,
    strippedParamsNull,
    strippedParamsObj,
  ]) {
    assert.equal(isRecord(bad), false);
  }

  // Valid plain and cross-realm plain objects remain accepted.
  assert.equal(isRecord({ a: 1 }), true);
  assert.equal(isRecord(Object.create(null)), true);
  assert.equal(isRecord(vm.runInNewContext('({ a: 1 })')), true);
  assert.equal(isRecord(vm.runInNewContext('Object.create(null)')), true);
});

test('validRelativePath rejects Windows drive-relative and drive-absolute paths', () => {
  for (const bad of [
    'C:secret/file.knolo',
    'c:file.knolo',
    'C:/secret/file.knolo',
    'D:',
    'z:relative.json',
    'A:/top.knolo',
  ]) {
    assert.equal(
      validRelativePath(bad),
      false,
      `expected validRelativePath(${JSON.stringify(bad)}) to be false`
    );
  }

  for (const ok of ['docs/readme.md', 'pack.knolo', 'a/b/c-1_2.knolo']) {
    assert.equal(validRelativePath(ok), true);
  }
});
