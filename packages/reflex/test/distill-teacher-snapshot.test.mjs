import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeReflexTeacherRecordRootV1,
  distillReflexBehaviorV1,
  validateReflexExtractionRecordV1,
  validateReflexTeacherRecordV1,
} from '../dist/index.js';

const provenance = {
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

function makeRecord(overrides = {}) {
  return {
    schema: 'knolo.reflex.teacher-record/v1',
    id: 'record-1',
    family: 'recovery',
    query: 'recover account',
    teacherOutput: 'Use the approved path.',
    provenance: { ...provenance },
    ...overrides,
  };
}

test('distillReflexBehaviorV1 rejects sparse arrays, huge sparse arrays, -0 Proxy lengths, and null entries before sorting', async () => {
  const valid = makeRecord();
  const config = {
    namespace: 'support',
    extractor: () => ({ atoms: [makeAtom('support.recovery')] }),
  };

  const sparse = [valid];
  sparse.length = 2;
  await assert.rejects(
    () => distillReflexBehaviorV1(sparse, config),
    /must not be sparse/
  );

  const hugeSparse = [];
  hugeSparse.length = 1_000_000_000;
  await assert.rejects(
    () => distillReflexBehaviorV1(hugeSparse, config),
    /must not be sparse/
  );

  const negZeroProxy = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => distillReflexBehaviorV1(negZeroProxy, config),
    /Reflex teacher records are required/
  );

  await assert.rejects(
    () => distillReflexBehaviorV1([null, valid], config),
    /Invalid Reflex teacher record/
  );

  const sparseSourceIds = [
    'sha256-cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
  ];
  sparseSourceIds.length = 2;
  assert.throws(
    () =>
      validateReflexTeacherRecordV1(makeRecord({ sourceIds: sparseSourceIds })),
    /sourceIds are invalid/
  );
});

test('validateReflexTeacherRecordV1 and distillReflexBehaviorV1 read teacher record and config properties once (TOCTOU defense)', async () => {
  const base = makeRecord();
  const recordRoot = computeReflexTeacherRecordRootV1(base);

  let outputReads = 0;
  let acceptedReads = 0;
  let rootReads = 0;
  const getterRecord = {
    schema: base.schema,
    id: base.id,
    family: base.family,
    query: base.query,
    get teacherOutput() {
      outputReads += 1;
      return outputReads === 1 ? base.teacherOutput : 'Tampered output.';
    },
    get accepted() {
      acceptedReads += 1;
      return acceptedReads === 1 ? true : false;
    },
    provenance: { ...provenance },
    get recordRoot() {
      rootReads += 1;
      return rootReads === 1
        ? recordRoot
        : 'sha256-ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff';
    },
  };

  validateReflexTeacherRecordV1(getterRecord);
  assert.equal(outputReads, 1);
  assert.equal(acceptedReads, 1);
  assert.equal(rootReads, 1);

  outputReads = 0;
  acceptedReads = 0;
  rootReads = 0;
  let namespaceReads = 0;
  let extractorReads = 0;
  const getterConfig = {
    get namespace() {
      namespaceReads += 1;
      return namespaceReads === 1 ? 'support' : 'tampered';
    },
    get extractor() {
      extractorReads += 1;
      return extractorReads === 1
        ? () => ({ atoms: [makeAtom('support.recovery')] })
        : () => ({ atoms: [] });
    },
  };

  const result = await distillReflexBehaviorV1([getterRecord], getterConfig);
  assert.equal(outputReads, 1);
  assert.equal(acceptedReads, 1);
  assert.equal(rootReads, 1);
  assert.equal(namespaceReads, 1);
  assert.equal(extractorReads, 1);
  assert.equal(result.acceptedRecordIds.length, 1);
  assert.equal(result.extractionRecords[0].teacherOutput, base.teacherOutput);
  assert.equal(result.extractionRecords[0].teacherRecordRoot, recordRoot);
  validateReflexExtractionRecordV1(result.extractionRecords[0]);
});

test('distillReflexBehaviorV1 isolates snapshots from async mid-loop mutations and revoked Proxies', async () => {
  const sourceA =
    'sha256-cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc';
  const sourceB =
    'sha256-dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd';
  const record1 = makeRecord({ id: 'record-1', sourceIds: [sourceA] });
  const record2 = makeRecord({ id: 'record-2', sourceIds: [sourceA] });
  const revocable = Proxy.revocable(record1, {});
  const records = [revocable.proxy, record2];

  const result = await distillReflexBehaviorV1(records, {
    namespace: 'support',
    extractor: async (rec) => {
      if (rec.id === 'record-1') {
        revocable.revoke();
        records.pop();
      }
      rec.teacherOutput = 'Mutated inside extractor.';
      rec.family = 'mutated-family';
      rec.sourceIds.push(sourceB);
      rec.provenance.datasetSplit = 'test';
      return { atoms: [makeAtom(`support.${rec.id}`)] };
    },
  });

  assert.deepEqual(result.acceptedRecordIds, ['record-1', 'record-2']);
  assert.equal(result.extractionRecords.length, 2);
  for (const extracted of result.extractionRecords) {
    assert.equal(extracted.family, 'recovery');
    assert.equal(extracted.teacherOutput, 'Use the approved path.');
    assert.deepEqual(extracted.sourceIds, [sourceA]);
    assert.equal(extracted.provenance.datasetSplit, 'calibration');
    validateReflexExtractionRecordV1(extracted);
  }
});

test('validateReflexTeacherRecordV1 and distillReflexBehaviorV1 ignore inherited optional fields and reject prototype-only records', async () => {
  const valid = makeRecord();
  const inheritedRecord = Object.create(valid);
  assert.throws(
    () => validateReflexTeacherRecordV1(inheritedRecord),
    /Invalid Reflex teacher record schema/
  );

  const strippedError = Object.assign(new Error('boom'), valid);
  Object.setPrototypeOf(strippedError, null);
  assert.throws(
    () => validateReflexTeacherRecordV1(strippedError),
    /Invalid Reflex teacher record\./
  );

  const taggedStrippedError = Object.assign(new Error('boom'), valid);
  Object.defineProperty(taggedStrippedError, Symbol.toStringTag, {
    value: 'Object',
    enumerable: false,
  });
  Object.setPrototypeOf(taggedStrippedError, null);
  assert.throws(
    () => validateReflexTeacherRecordV1(taggedStrippedError),
    /Invalid Reflex teacher record\./
  );

  const inheritedProvenance = makeRecord({
    provenance: Object.create(provenance),
  });
  assert.throws(
    () => validateReflexTeacherRecordV1(inheritedProvenance),
    /Teacher provenance teacherModelId is required/
  );

  const ownWithInheritedOptional = Object.assign(
    Object.create({
      accepted: false,
      recordRoot:
        'sha256-ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
    }),
    valid
  );
  const configWithInheritedLimit = Object.assign(
    Object.create({ maxClusterAtoms: 1 }),
    {
      namespace: 'support',
      extractor: () => ({
        atoms: [makeAtom('support.one'), makeAtom('support.two', 'constraint')],
      }),
    }
  );

  const result = await distillReflexBehaviorV1(
    [ownWithInheritedOptional],
    configWithInheritedLimit
  );
  assert.deepEqual(result.acceptedRecordIds, ['record-1']);
  assert.equal(result.bundles[0].requiredAtomKeys.length, 2);
  validateReflexExtractionRecordV1(result.extractionRecords[0]);
});
