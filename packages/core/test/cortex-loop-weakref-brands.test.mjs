import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { askCortex, runCortexRetrievalRound } from '../dist/cortex/loop.js';

test('askCortex and runCortexRetrievalRound reject prototype-stripped WeakRef and FinalizationRegistry inputs', async () => {
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), Object.prototype);
  const crossWeakRef = vm.runInNewContext(
    'Object.setPrototypeOf(new WeakRef({}), Object.prototype)'
  );
  const strippedReg = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    Object.prototype
  );
  const crossReg = vm.runInNewContext(
    'Object.setPrototypeOf(new FinalizationRegistry(() => {}), Object.prototype)'
  );

  for (const exotic of [strippedWeakRef, crossWeakRef, strippedReg, crossReg]) {
    await assert.rejects(() => askCortex(exotic));
    await assert.rejects(() => runCortexRetrievalRound(exotic));
  }
});
