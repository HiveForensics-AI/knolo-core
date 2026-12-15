import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeReflexExtractionRootV1,
  computeReflexTeacherRecordRootV1,
  validateReflexExtractionRecordV1,
} from '../dist/distill.js';

const DIGEST = `sha256-${'a'.repeat(64)}`;

function makeValidExtractionRecord() {
  const provenance = {
    teacherModelId: 'teacher-1',
    teacherRevision: 'rev-1',
    promptContractDigest: DIGEST,
    extractorId: 'ext-1',
    extractorRevision: 'rev-1',
    extractionContractDigest: DIGEST,
    judgeId: 'judge-1',
    judgeRevision: 'rev-1',
    datasetSplit: 'train',
  };
  const teacherBase = {
    schema: 'knolo.reflex.teacher-record/v1',
    id: 'rec-1',
    family: 'billing',
    query: 'how to refund',
    teacherOutput: 'issue refund',
    sourceIds: [DIGEST],
    accepted: true,
    provenance,
  };
  const teacherRecordRoot = computeReflexTeacherRecordRootV1(teacherBase);
  const extraction = {
    atoms: [],
    triggerAtomKeys: ['refund'],
    behaviorSignature: 'billing-refund',
  };
  const extractionRoot = computeReflexExtractionRootV1(
    teacherRecordRoot,
    extraction
  );
  return {
    schema: 'knolo.reflex.extraction-record/v1',
    recordId: 'rec-1',
    family: 'billing',
    query: 'how to refund',
    teacherOutput: 'issue refund',
    sourceIds: [DIGEST],
    accepted: true,
    clusterId: DIGEST,
    provenance,
    teacherRecordRoot,
    extraction,
    extractionRoot,
  };
}

test('validateReflexExtractionRecordV1 rejects inherited properties, array provenance, and sparse arrays while valid records pass', () => {
  const valid = makeValidExtractionRecord();
  assert.doesNotThrow(() => validateReflexExtractionRecordV1(valid));

  // Inherited schema/record properties
  assert.throws(
    () => validateReflexExtractionRecordV1(Object.create(valid)),
    /Invalid Reflex extraction record schema/
  );

  // Sparse sourceIds
  const sparseSources = structuredClone(valid);
  const sArr = [];
  sArr.length = 1;
  sparseSources.sourceIds = sArr;
  assert.throws(
    () => validateReflexExtractionRecordV1(sparseSources),
    /sourceIds are invalid/
  );

  // Array provenance
  const arrayProv = structuredClone(valid);
  arrayProv.provenance = Object.assign([], valid.provenance);
  assert.throws(
    () => validateReflexExtractionRecordV1(arrayProv),
    /provenance is required/
  );

  // Sparse triggerAtomKeys
  const sparseTriggers = structuredClone(valid);
  const tArr = [];
  tArr.length = 1;
  sparseTriggers.extraction.triggerAtomKeys = tArr;
  assert.throws(
    () => validateReflexExtractionRecordV1(sparseTriggers),
    /trigger keys are invalid/
  );

  // Sparse atoms
  const sparseAtoms = structuredClone(valid);
  const aArr = [];
  aArr.length = 1;
  sparseAtoms.extraction.atoms = aArr;
  assert.throws(
    () => validateReflexExtractionRecordV1(sparseAtoms),
    /atoms are invalid/
  );
});
