import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { applyChanges, combinations } from '../dist/kite/counterfactual.js';
import { KiteError } from '../dist/kite/errors.js';

function makeArgumentsObject(extra) {
  const args = (function () {
    return arguments;
  })();
  Object.assign(args, extra);
  return args;
}

function stripProto(value, extra) {
  Object.setPrototypeOf(value, Object.prototype);
  if (extra) Object.assign(value, extra);
  return value;
}

test('applyChanges rejects exotic built-in change records without instanceof Error and accepts cross-realm Maps', () => {
  const crossBase = vm.runInNewContext('new Map([["ob-1", true]])');
  const applied = applyChanges(crossBase, [
    { id: 'c1', obligationId: 'ob-1', kind: 'retract' },
  ]);
  assert.equal(applied.get('ob-1'), false);

  const validChange = { id: 'c1', obligationId: 'ob-1', kind: 'retract' };
  const rejected = Promise.reject(new Error('ignored'));
  rejected.catch(() => {});

  const exoticChanges = [
    Object.assign(new Date(), validChange),
    Object.assign(new Map(), validChange),
    Object.assign(new Error('boom'), validChange),
    Object.assign(vm.runInNewContext('new Error("cross")'), validChange),
    Object.assign(rejected, validChange),
    makeArgumentsObject(validChange),
    stripProto(new Map(), validChange),
    stripProto(new Error('stripped'), validChange),
    stripProto(vm.runInNewContext('new Error("stripped-cross")'), validChange),
    Object.defineProperty({ ...validChange }, Symbol.toStringTag, {
      value: 'Spoofed',
      configurable: true,
    }),
  ];

  for (const exotic of exoticChanges) {
    assert.throws(
      () => applyChanges(crossBase, [exotic]),
      (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
    );
  }
});

test('combinations and applyChanges fail closed when a Proxy mutates array length during descriptor traversal', () => {
  const backing = ['a', 'b'];
  const mutatingProxy = new Proxy(backing, {
    getOwnPropertyDescriptor(target, prop) {
      const desc = Reflect.getOwnPropertyDescriptor(target, prop);
      if (prop === '0') target.push('c');
      return desc;
    },
  });

  assert.throws(
    () => combinations(mutatingProxy, 1),
    (err) => err instanceof KiteError && err.code === 'KITE_CONTRACT_INVALID'
  );
});
