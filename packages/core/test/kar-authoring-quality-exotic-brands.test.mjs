import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  inspectCegQuality,
  inspectKarReadiness,
} from '../dist/experimental/kar/authoring/quality.js';

test('inspectCegQuality and inspectKarReadiness reject prototype-stripped WeakRef and FinalizationRegistry', () => {
  const strippedWeakRef = Object.setPrototypeOf(
    new WeakRef({}),
    Object.prototype
  );
  const strippedReg = vm.runInNewContext(
    'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
  );
  assert.equal(inspectCegQuality(strippedWeakRef).ok, false);
  assert.equal(inspectCegQuality(strippedReg).ok, false);
  assert.equal(inspectKarReadiness(strippedWeakRef, []).ok, false);
  assert.equal(inspectKarReadiness(strippedReg, []).ok, false);
});
