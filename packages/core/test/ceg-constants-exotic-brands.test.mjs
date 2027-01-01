import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { resolveLimits } from '../dist/experimental/kar/authoring/constants.js';

function makeArgumentsObject() {
  return (function () {
    return arguments;
  })();
}

function stripProto(value, proto = Object.prototype) {
  Object.setPrototypeOf(value, proto);
  Object.assign(value, { maxDepth: 4 });
  return value;
}

test('resolveLimits rejects prototype-stripped built-ins, arguments, own Symbol.toStringTag, and cross-realm Errors without instanceof Error', () => {
  const rejected = Promise.reject(new Error('ignored'));
  rejected.catch(() => {});

  const exoticOverrides = [
    makeArgumentsObject(),
    Object(Symbol('s')),
    Object(1n),
    new SharedArrayBuffer(8),
    vm.runInNewContext('new Error("cross")'),
    vm.runInNewContext('new Date()'),
    vm.runInNewContext('new Map()'),
    stripProto(new Date()),
    stripProto(new Map()),
    stripProto(new Set()),
    stripProto(new Error('same-realm')),
    stripProto(vm.runInNewContext('new Error("cross-stripped")')),
    stripProto(new Error('null-proto'), null),
    stripProto(vm.runInNewContext('new Error("cross-null")'), null),
    stripProto(rejected),
    stripProto(new Uint8Array(0)),
    stripProto(new ArrayBuffer(0)),
    stripProto(new DataView(new ArrayBuffer(0))),
    Object.defineProperty({ maxDepth: 4 }, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    }),
  ];

  for (const exotic of exoticOverrides) {
    assert.throws(
      () => resolveLimits(exotic),
      /CEG limits override must be an object\./
    );
  }

  assert.equal(resolveLimits({ maxDepth: 4 }).maxDepth, 4);
  assert.equal(
    resolveLimits(Object.assign(Object.create(null), { maxDepth: 5 })).maxDepth,
    5
  );
});
