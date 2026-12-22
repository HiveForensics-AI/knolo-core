import assert from 'node:assert/strict';
import test from 'node:test';
import { diagnostic, hasErrors, sortDiagnostics } from '../dist/experimental/kar/authoring/diagnostics.js';

test('hasErrors and sortDiagnostics reject non-arrays, sparse holes, and null entries while sorting validly', () => {
  assert.throws(() => hasErrors(null), TypeError);
  assert.throws(() => sortDiagnostics('bad'), TypeError);

  const sparse = new Array(2);
  sparse[0] = diagnostic('warning', 'W1', 'a', 'warn');
  assert.throws(() => hasErrors(sparse), TypeError);
  assert.throws(() => sortDiagnostics(sparse), TypeError);
  assert.throws(() => hasErrors([null]), TypeError);

  const d1 = diagnostic('warning', 'W1', 'b', 'm');
  const d2 = diagnostic('error', 'E1', 'a', 'm');
  assert.equal(hasErrors([d1]), false);
  assert.equal(hasErrors([d1, d2]), true);
  assert.deepEqual(sortDiagnostics([d1, d2]), [d2, d1]);
});
