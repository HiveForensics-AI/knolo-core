import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeReflexExtractionRootV1,
  computeReflexTeacherRecordRootV1,
  distillReflexBehaviorV1,
  distillReflexFrozenExtractionsV1,
  validateReflexExtractionRecordV1,
  validateReflexTeacherRecordV1,
} from '../dist/index.js';

const baseProvenance = {
  teacherModelId: 'teacher-model',
  teacherRevision: 'teacher-revision',
  promptContractDigest:
    'sha256-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  extractorId: 'extractor',
  extractorRevision: 'extractor-v1',
  extractionContractDigest:
    'sha256-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  judgeId: 'judge',
  judgeRevision: 'judge-v1',
  datasetSplit: 'calibration',
};

function makeAtom(key, type = 'intent') {
  return {
    schema: 'knolo.reflex.atom/v1',
    type,
    key,
    scope: { namespace: 'support' },
    requires: [],
    conflicts: [],
    sourceIds: [],
    body: { instruction: key },
  };
}

function makeTeacherRecord(overrides = {}) {
  return {
    schema: 'knolo.reflex.teacher-record/v1',
    id: 'rec-1',
    family: 'recovery',
    query: 'recover account',
    teacherOutput: 'Verify identity first.',
    provenance: { ...baseProvenance },
    ...overrides,
  };
}

test('distillReflexBehaviorV1 snapshots records and config before async extractor mutations', async () => {
  const sourceId =
    'sha256-cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc';
  const record = makeTeacherRecord({ sourceIds: [sourceId] });
  const expectedRoot = computeReflexTeacherRecordRootV1(record);
  const inputRecord = { ...record, recordRoot: expectedRoot };
  const outputSchema = { type: 'object', additionalProperties: false };
  const config = {
    namespace: 'support',
    outputSchema,
    maxClusterAtoms: 8,
    extractor: async (arg) => {
      // Mutate caller's input record, config, schema, and the argument passed to extractor across an await boundary.
      inputRecord.id = 'tampered-id';
      inputRecord.family = 'tampered-family';
      inputRecord.teacherOutput = 'tampered-output';
      inputRecord.sourceIds.length = 0;
      inputRecord.provenance.datasetSplit = 'test';
      config.namespace = 'tampered-ns';
      config.maxClusterAtoms = 1;
      outputSchema.additionalProperties = true;
      arg.family = 'mutated-arg';
      arg.provenance.teacherModelId = 'mutated-model';
      await Promise.resolve();
      return {
        atoms: [makeAtom('support.recovery')],
        behaviorSignature: 'recovery-flow',
      };
    },
  };

  const result = await distillReflexBehaviorV1([inputRecord], config);
  assert.deepEqual(result.acceptedRecordIds, ['rec-1']);
  assert.equal(result.extractionRecords.length, 1);
  assert.equal(result.extractionRecords[0].recordId, 'rec-1');
  assert.equal(result.extractionRecords[0].family, 'recovery');
  assert.equal(
    result.extractionRecords[0].teacherOutput,
    'Verify identity first.'
  );
  assert.deepEqual(result.extractionRecords[0].sourceIds, [sourceId]);
  assert.equal(
    result.extractionRecords[0].provenance.datasetSplit,
    'calibration'
  );
  assert.equal(
    result.extractionRecords[0].provenance.teacherModelId,
    'teacher-model'
  );
  assert.equal(result.extractionRecords[0].teacherRecordRoot, expectedRoot);
  assert.equal(result.bundles[0].namespace, 'support');
  assert.equal(result.bundles[0].outputSchema.additionalProperties, false);
  validateReflexExtractionRecordV1(result.extractionRecords[0]);
});

test('validateReflexTeacherRecordV1 and validateReflexExtractionRecordV1 read getters once (no TOCTOU)', async () => {
  const base = makeTeacherRecord();
  const root = computeReflexTeacherRecordRootV1(base);

  let outputReads = 0;
  const getterTeacher = {
    ...base,
    recordRoot: root,
    get teacherOutput() {
      outputReads += 1;
      return outputReads === 1 ? base.teacherOutput : 'forged-on-second-read';
    },
  };
  validateReflexTeacherRecordV1(getterTeacher);
  assert.equal(outputReads, 1);

  const distilled = await distillReflexBehaviorV1([base], {
    namespace: 'support',
    extractor: () => ({
      atoms: [makeAtom('support.recovery')],
      behaviorSignature: 'sig-a',
    }),
  });
  const validExt = distilled.extractionRecords[0];

  let extReads = 0;
  const getterExtractionRecord = {
    ...validExt,
    get extraction() {
      extReads += 1;
      return extReads === 1
        ? validExt.extraction
        : { atoms: [makeAtom('support.forged')], behaviorSignature: 'sig-b' };
    },
  };
  validateReflexExtractionRecordV1(getterExtractionRecord);
  assert.equal(extReads, 1);

  // distillReflexFrozenExtractionsV1 must also read each extraction record field only once.
  let frozenExtReads = 0;
  const frozenGetterRecord = {
    ...validExt,
    get extraction() {
      frozenExtReads += 1;
      return frozenExtReads === 1
        ? validExt.extraction
        : { atoms: [makeAtom('support.forged')] };
    },
  };
  const replayed = await distillReflexFrozenExtractionsV1(
    [frozenGetterRecord],
    { namespace: 'support' }
  );
  assert.equal(frozenExtReads, 1);
  assert.equal(replayed.atoms[0].key, 'support.recovery');
});

test('rejects sparse arrays across teacher records, extraction records, sourceIds, atoms, and triggerAtomKeys', async () => {
  const valid = makeTeacherRecord();
  const sparseRecords = new Array(2);
  sparseRecords[0] = valid;
  await assert.rejects(
    distillReflexBehaviorV1(sparseRecords, {
      namespace: 'support',
      extractor: () => ({ atoms: [makeAtom('support.recovery')] }),
    }),
    /sparse/i
  );

  const sparseSources = new Array(1);
  assert.throws(
    () =>
      validateReflexTeacherRecordV1(
        makeTeacherRecord({ sourceIds: sparseSources })
      ),
    /sourceIds/i
  );
  assert.throws(
    () =>
      computeReflexTeacherRecordRootV1(
        makeTeacherRecord({ sourceIds: sparseSources })
      ),
    /sourceIds/i
  );

  const sparseAtoms = new Array(1);
  assert.throws(
    () =>
      computeReflexExtractionRootV1(
        'sha256-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        { atoms: sparseAtoms }
      ),
    /sparse/i
  );

  const sparseTriggers = new Array(1);
  assert.throws(
    () =>
      computeReflexExtractionRootV1(
        'sha256-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        {
          atoms: [makeAtom('support.recovery')],
          triggerAtomKeys: sparseTriggers,
        }
      ),
    /trigger keys/i
  );

  await assert.rejects(
    distillReflexBehaviorV1([valid], {
      namespace: 'support',
      extractor: () => ({ atoms: sparseAtoms }),
    }),
    /sparse/i
  );

  await assert.rejects(
    distillReflexBehaviorV1([valid], {
      namespace: 'support',
      extractor: () => ({
        atoms: [makeAtom('support.recovery')],
        triggerAtomKeys: 'not-an-array',
      }),
    }),
    /trigger keys/i
  );

  await assert.rejects(
    distillReflexBehaviorV1([valid], {
      namespace: 'support',
      extractor: () => ({
        atoms: [makeAtom('support.recovery')],
        behaviorSignature: 123,
      }),
    }),
    /behavior signature/i
  );

  const distilled = await distillReflexBehaviorV1([valid], {
    namespace: 'support',
    extractor: () => ({ atoms: [makeAtom('support.recovery')] }),
  });
  const sparseFrozen = new Array(2);
  sparseFrozen[0] = distilled.extractionRecords[0];
  await assert.rejects(
    distillReflexFrozenExtractionsV1(sparseFrozen, { namespace: 'support' }),
    /sparse/i
  );
});

test('rejects non-plain records, prototype-stripped built-ins, inherited fields, unknown keys, and unsafe config limits', async () => {
  const valid = makeTeacherRecord();
  const strippedDate = Object.setPrototypeOf(new Date(), null);
  Object.assign(strippedDate, valid);
  assert.throws(
    () => validateReflexTeacherRecordV1(strippedDate),
    /Invalid Reflex teacher record/i
  );

  const inheritedTeacher = Object.create(valid);
  assert.throws(
    () => validateReflexTeacherRecordV1(inheritedTeacher),
    /Invalid Reflex teacher record/i
  );

  assert.throws(
    () => validateReflexTeacherRecordV1({ ...valid, extraField: true }),
    /Unknown teacher record field/i
  );
  assert.throws(
    () =>
      validateReflexTeacherRecordV1(
        makeTeacherRecord({
          provenance: { ...baseProvenance, unknownKey: 'x' },
        })
      ),
    /Unknown teacher provenance field/i
  );

  // Unsafe integer, -0, and invalid renderer/outputSchema/unknown keys in config must fail closed.
  for (const badConfig of [
    null,
    Object.create({ namespace: 'support', extractor: () => ({ atoms: [] }) }),
    {
      namespace: 'support',
      extractor: () => ({ atoms: [] }),
      maxClusterAtoms: 1e20,
    },
    {
      namespace: 'support',
      extractor: () => ({ atoms: [] }),
      maxClusterAtoms: -0,
    },
    {
      namespace: 'support',
      extractor: () => ({ atoms: [] }),
      renderer: 'custom-renderer',
    },
    {
      namespace: 'support',
      extractor: () => ({ atoms: [] }),
      outputSchema: [],
    },
    {
      namespace: 'support',
      extractor: () => ({ atoms: [] }),
      unexpected: true,
    },
  ]) {
    await assert.rejects(distillReflexBehaviorV1([valid], badConfig));
  }

  // Null-prototype config and teacher records are accepted cleanly without
  // mutating Object.prototype, while objects with a custom prototype are rejected.
  const nullProtoConfig = Object.assign(Object.create(null), {
    namespace: 'support',
    extractor: () => ({ atoms: [makeAtom('support.recovery')] }),
  });
  const nullProtoRecord = Object.assign(Object.create(null), valid, {
    provenance: Object.assign(Object.create(null), baseProvenance),
  });
  const result = await distillReflexBehaviorV1(
    [nullProtoRecord],
    nullProtoConfig
  );
  assert.equal(result.acceptedRecordIds.length, 1);
  validateReflexExtractionRecordV1(result.extractionRecords[0]);
});

test('rejects revoked proxies and stripped weak built-ins without a raw TypeError', async () => {
  const revoked = (target) => {
    const { proxy, revoke } = Proxy.revocable(target, {});
    revoke();
    return proxy;
  };
  const valid = makeTeacherRecord();
  const stripped = [new WeakRef({}), new FinalizationRegistry(() => {})].map(
    (value) =>
      Object.assign(Object.setPrototypeOf(value, Object.prototype), valid)
  );
  const cleanError = (err) => !/revoked/i.test(err.message);
  for (const bad of [revoked({}), revoked([]), ...stripped]) {
    assert.throws(() => validateReflexTeacherRecordV1(bad), cleanError);
  }
  await assert.rejects(distillReflexBehaviorV1(revoked([]), {}), cleanError);
  await assert.rejects(
    distillReflexBehaviorV1([valid], revoked({})),
    cleanError
  );
});
