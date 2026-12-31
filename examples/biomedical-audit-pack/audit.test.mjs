import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditDesign, exampleManifest } from './audit.mjs';

test('both failure modes are independently detected in the 24-donor example', () => {
  const result = auditDesign(exampleManifest());
  assert.equal(result.donorCount, 24);
  assert.equal(result.runCount, 48);
  assert.equal(result.overlappingDonors.length, 24);
  assert.equal(result.perfectBatchConfounding, true);
  assert.equal(result.decision, 'ABSTAIN');
});
test('donor leakage alone is enough to abstain', () => {
  const result = auditDesign(exampleManifest({ confound: false }));
  assert.equal(result.overlappingDonors.length, 24);
  assert.equal(result.perfectBatchConfounding, false);
  assert.equal(result.decision, 'ABSTAIN');
});
test('complete batch confounding alone is enough to abstain', () => {
  const result = auditDesign(exampleManifest({ leak: false }));
  assert.equal(result.overlappingDonors.length, 0);
  assert.equal(result.perfectBatchConfounding, true);
  assert.equal(result.decision, 'ABSTAIN');
});
test('absence of these two flags is not a validated biomarker claim', () => {
  const result = auditDesign(exampleManifest({ leak: false, confound: false }));
  assert.equal(result.overlappingDonors.length, 0);
  assert.deepEqual(result.mixedBatches, ['A', 'B']);
  assert.equal(result.decision, 'NO_FLAGS_IN_SCOPE');
});
test('missing identifiers and duplicate runs fail closed', () => {
  const rows = exampleManifest();
  assert.throws(() => auditDesign([...rows, rows[0]]), /Duplicate run/);
  assert.throws(
    () => auditDesign([{ ...rows[0], donor: '' }]),
    /Missing donor/
  );
  assert.throws(
    () => auditDesign([{ ...rows[0], split: 'unknown' }]),
    /Unknown split/
  );
});
test('input order does not change the decision or report', () => {
  const rows = exampleManifest();
  assert.deepEqual(auditDesign(rows), auditDesign(rows.toReversed()));
});
