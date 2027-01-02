import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeReflexTeacherRecordRootV1,
  distillReflexBehaviorV1,
  distillReflexFrozenExtractionsV1,
  validateReflexExtractionRecordV1,
  validateReflexTeacherRecordV1,
} from '../dist/distill.js';

const DIGEST_A = 'sha256-' + 'a'.repeat(64);
const DIGEST_B = 'sha256-' + 'b'.repeat(64);

function makeProvenance() {
  return {
    teacherModelId: 'teacher-v1',
    teacherRevision: 'rev-1',
    promptContractDigest: DIGEST_A,
    extractorId: 'extractor-v1',
    extractorRevision: 'rev-1',
    extractionContractDigest: DIGEST_B,
    judgeId: 'judge-v1',
    judgeRevision: 'rev-1',
    datasetSplit: 'train',
  };
}

function makeTeacherRecord(overrides = {}) {
  const base = {
    schema: 'knolo.reflex.teacher-record/v1',
    id: 'rec-1',
    family: 'support',
    query: 'reset password',
    teacherOutput: 'Use the password reset page.',
    sourceIds: [DIGEST_A],
    accepted: true,
    provenance: makeProvenance(),
    ...overrides,
  };
  return {
    ...base,
    recordRoot: computeReflexTeacherRecordRootV1(base),
  };
}

test('validateReflexTeacherRecordV1 rejects reparented exotic built-ins, inherited fields, and sparse sourceIds', () => {
  const valid = makeTeacherRecord();
  validateReflexTeacherRecordV1(valid);

  const reparentedDate = Object.assign(new Date(), valid);
  Object.setPrototypeOf(reparentedDate, Object.prototype);
  assert.throws(
    () => validateReflexTeacherRecordV1(reparentedDate),
    /Invalid Reflex teacher record/
  );

  const reparentedProv = Object.assign(new Map(), makeProvenance());
  Object.setPrototypeOf(reparentedProv, Object.prototype);
  assert.throws(
    () =>
      validateReflexTeacherRecordV1({
        ...valid,
        provenance: reparentedProv,
      }),
    /Teacher record provenance is required/
  );

  const inherited = Object.create(valid);
  assert.throws(
    () => validateReflexTeacherRecordV1(inherited),
    /Invalid Reflex teacher record/
  );

  const sparseSources = new Array(1);
  assert.throws(
    () =>
      validateReflexTeacherRecordV1({
        ...valid,
        sourceIds: sparseSources,
      }),
    /sourceIds are invalid/
  );
});

test('validateReflexExtractionRecordV1 rejects reparented exotic objects and sparse arrays', () => {
  const reparented = new Set();
  Object.setPrototypeOf(reparented, Object.prototype);
  assert.throws(
    () => validateReflexExtractionRecordV1(reparented),
    /Invalid Reflex extraction record/
  );

  const inherited = Object.create({
    schema: 'knolo.reflex.extraction-record/v1',
  });
  assert.throws(
    () => validateReflexExtractionRecordV1(inherited),
    /Invalid Reflex extraction record/
  );
});

test('distillReflexBehaviorV1 and distillReflexFrozenExtractionsV1 reject sparse record arrays and exotic configs', async () => {
  const sparseRecords = new Array(1);
  await assert.rejects(
    () =>
      distillReflexBehaviorV1(sparseRecords, {
        namespace: 'support',
        extractor: () => ({ atoms: [] }),
      }),
    /Reflex teacher records are required/
  );

  const reparentedConfig = Object.assign(new Date(), {
    namespace: 'support',
    extractor: () => ({ atoms: [] }),
  });
  Object.setPrototypeOf(reparentedConfig, Object.prototype);
  await assert.rejects(
    () => distillReflexBehaviorV1([], reparentedConfig),
    /Reflex distillation config is required/
  );

  await assert.rejects(
    () =>
      distillReflexFrozenExtractionsV1(new Array(1), {
        namespace: 'support',
      }),
    /Reflex extraction records are required/
  );
});
