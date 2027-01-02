import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { assertPlanSize } from '../dist/evidence.js';

test('assertPlanSize rejects primitives, arrays, and exotic built-ins', () => {
  assert.doesNotThrow(() => assertPlanSize({ version: 1 }));

  for (const bad of [
    null,
    'text',
    123,
    [],
    new Date(),
    new Map(),
    new Set(),
    new RegExp('a'),
  ]) {
    assert.throws(
      () => assertPlanSize(bad),
      (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
    );
  }

  const reparented = new Date();
  Object.setPrototypeOf(reparented, Object.prototype);
  assert.throws(
    () => assertPlanSize(reparented),
    (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
  );
});
