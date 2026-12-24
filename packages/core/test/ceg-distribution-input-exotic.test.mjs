import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDistributionFiles,
  loadKarBundle,
} from '../dist/experimental/kar/authoring/distribution.js';

test('distribution entrypoints reject reparented Promise, WeakRef, and FinalizationRegistry inputs', () => {
  const reparented = [
    Object.setPrototypeOf(Promise.resolve(1), Object.prototype),
    Object.setPrototypeOf(new WeakRef({}), Object.prototype),
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
  ];
  for (const exotic of reparented) {
    const b = buildDistributionFiles(exotic);
    assert.equal(b.ok, false);
    assert.equal(b.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');

    const l = loadKarBundle(exotic);
    assert.equal(l.ok, false);
    assert.equal(l.diagnostics[0].code, 'CEG_MANIFEST_MISMATCH');
  }
});
