import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { lintCegSource } from '../dist/experimental/kar/authoring/lint.js';

test('lintCegSource rejects prototype-stripped WeakRef and FinalizationRegistry inputs', () => {
  const strippedWeakRef = Object.setPrototypeOf(
    new WeakRef({}),
    Object.prototype
  );
  const strippedReg = vm.runInNewContext(
    'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
  );
  const r1 = lintCegSource(strippedWeakRef);
  assert.ok(Array.isArray(r1) && r1.some((d) => d.severity === 'error'));
  const r2 = lintCegSource(strippedReg);
  assert.ok(Array.isArray(r2) && r2.some((d) => d.severity === 'error'));
});
