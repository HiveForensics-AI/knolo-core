import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createBoundedExcerpt, parseExcerpt } from '../dist/composition/excerpt.js';

test('createBoundedExcerpt and parseExcerpt reject prototype-stripped and cross-realm WeakRef and FinalizationRegistry inputs', () => {
  const cases = [
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    Object.setPrototypeOf(vm.runInNewContext('new WeakRef({})'), Object.prototype),
    Object.setPrototypeOf(vm.runInNewContext('new FinalizationRegistry(() => {})'), null),
  ];
  for (const bad of cases) {
    assert.throws(() => createBoundedExcerpt(bad), /object|EXCERPT_INVALID/i);
    assert.throws(() => parseExcerpt(bad), /object|EXCERPT_INVALID/i);
  }
});
