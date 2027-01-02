import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { assertProviderCompatible } from '../dist/index.js';

test('assertProviderCompatible rejects prototype-stripped and cross-realm WeakRef and FinalizationRegistry options', () => {
  const cases = [
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    Object.setPrototypeOf(vm.runInNewContext('new FinalizationRegistry(() => {})'), null),
  ];
  for (const bad of cases) {
    assert.throws(() => assertProviderCompatible(bad), TypeError);
  }
});
