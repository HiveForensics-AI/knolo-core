import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { recall } from '../dist/memory/recall.js';

test('recall rejects reparented Promise, WeakRef, and FinalizationRegistry options', () => {
  const cases = [
    Object.setPrototypeOf(Promise.resolve(1), Object.prototype),
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(vm.runInNewContext('new WeakRef({})'), Object.prototype),
  ];
  for (const bad of cases) {
    assert.throws(() => recall([], 'hello', bad), /plain object|options/i);
  }
});
