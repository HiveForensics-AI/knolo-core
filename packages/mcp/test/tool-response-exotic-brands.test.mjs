import assert from 'node:assert/strict';
import test from 'node:test';
import { success } from '../dist/tool-response.js';

test('success rejects exotic built-ins and reparented built-ins', () => {
  const ok = success({ ok: true });
  assert.equal(ok.structuredContent.ok, true);

  for (const ctor of [
    () => new Date(),
    () => new Map(),
    () => new Set(),
    () => new RegExp('a'),
    () => new Error('boom'),
  ]) {
    assert.throws(() => success(ctor()), TypeError);
    const reparented = ctor();
    Object.setPrototypeOf(reparented, Object.prototype);
    assert.throws(() => success(reparented), TypeError);
  }
});
