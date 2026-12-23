import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { diffCegGraphs } from '../dist/experimental/kar/authoring/diff.js';

test('diffCegGraphs rejects prototype-stripped WeakRef and FinalizationRegistry inputs', () => {
  const strippedWeakRef = Object.setPrototypeOf(
    new WeakRef({}),
    Object.prototype
  );
  const strippedReg = vm.runInNewContext(
    'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
  );
  const res1 = diffCegGraphs(strippedWeakRef, strippedReg);
  assert.equal(res1.ok, false);
  const res2 = diffCegGraphs(strippedReg, strippedWeakRef);
  assert.equal(res2.ok, false);
});
