import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPackFingerprint,
  validateSidecarForPack,
} from '../dist/index.js';

test('createPackFingerprint distinguishes boundary-shifted blocks, docIds, and version fields', () => {
  // Block array boundary shifts
  const fpBlocksAbC = createPackFingerprint({
    meta: { version: 1 },
    docIds: [],
    blocks: ['ab', 'c'],
  });
  const fpBlocksABc = createPackFingerprint({
    meta: { version: 1 },
    docIds: [],
    blocks: ['a', 'bc'],
  });
  const fpBlocksAbc = createPackFingerprint({
    meta: { version: 1 },
    docIds: [],
    blocks: ['abc'],
  });

  assert.equal(new Set([fpBlocksAbC, fpBlocksABc, fpBlocksAbc]).size, 3);

  // Cross-field docIds / blocks boundary shifts
  const fpDocABlockBc = createPackFingerprint({
    meta: { version: 1 },
    docIds: ['a'],
    blocks: ['bc'],
  });
  const fpDocAbBlockC = createPackFingerprint({
    meta: { version: 1 },
    docIds: ['ab'],
    blocks: ['c'],
  });
  const fpDocAbcBlockEmpty = createPackFingerprint({
    meta: { version: 1 },
    docIds: ['abc'],
    blocks: [],
  });

  assert.equal(
    new Set([
      fpBlocksAbC,
      fpBlocksABc,
      fpBlocksAbc,
      fpDocABlockBc,
      fpDocAbBlockC,
      fpDocAbcBlockEmpty,
    ]).size,
    6
  );

  // docIds internal boundary shifts
  const fpDocIdsAbC = createPackFingerprint({
    meta: { version: 1 },
    docIds: ['ab', 'c'],
    blocks: ['x'],
  });
  const fpDocIdsABc = createPackFingerprint({
    meta: { version: 1 },
    docIds: ['a', 'bc'],
    blocks: ['x'],
  });
  assert.notEqual(fpDocIdsAbC, fpDocIdsABc);

  // Version / docIds boundary shift
  const fpV12Doc3 = createPackFingerprint({
    meta: { version: 12 },
    docIds: ['3'],
    blocks: ['x'],
  });
  const fpV1Doc23 = createPackFingerprint({
    meta: { version: 1 },
    docIds: ['23'],
    blocks: ['x'],
  });
  assert.notEqual(fpV12Doc3, fpV1Doc23);

  // Version / blocks boundary shift when docIds is empty
  const fpV12Block3 = createPackFingerprint({
    meta: { version: 12 },
    docIds: [],
    blocks: ['3'],
  });
  const fpV1Block23 = createPackFingerprint({
    meta: { version: 1 },
    docIds: [],
    blocks: ['23'],
  });
  assert.notEqual(fpV12Block3, fpV1Block23);

  // Delimiter injection resistance: strings containing ':' cannot mimic multiple fields
  const fpColonSpoof = createPackFingerprint({
    meta: { version: 1 },
    docIds: [],
    blocks: ['1:a:1:b'],
  });
  const fpTwoBlocks = createPackFingerprint({
    meta: { version: 1 },
    docIds: [],
    blocks: ['a', 'b'],
  });
  assert.notEqual(fpColonSpoof, fpTwoBlocks);

  // Determinism and format check
  assert.match(fpBlocksAbC, /^fnv1a-[0-9a-f]{8}$/);
  assert.equal(
    createPackFingerprint({ blocks: ['only'] }),
    createPackFingerprint({ meta: {}, docIds: [], blocks: ['only'] })
  );
});

test('validateSidecarForPack rejects sidecars built for a boundary-shifted pack', () => {
  const originalPack = {
    meta: { version: 1 },
    docIds: ['a'],
    blocks: ['bc'],
  };
  const shiftedPack = {
    meta: { version: 1 },
    docIds: ['ab'],
    blocks: ['c'],
  };
  const versionShiftedA = {
    meta: { version: 12 },
    docIds: ['3'],
    blocks: ['hello'],
  };
  const versionShiftedB = {
    meta: { version: 1 },
    docIds: ['23'],
    blocks: ['hello'],
  };

  const sidecarForOriginal = {
    version: 1,
    packFingerprint: createPackFingerprint(originalPack),
    modelId: 'embed-v1',
    dimension: 2,
    metric: 'cosine',
    createdAt: '2026-12-24T00:00:00.000Z',
    blocks: [{ blockId: 0, vector: [1, 0] }],
  };

  validateSidecarForPack({
    sidecar: sidecarForOriginal,
    pack: originalPack,
    modelId: 'embed-v1',
  });

  assert.throws(
    () =>
      validateSidecarForPack({
        sidecar: sidecarForOriginal,
        pack: shiftedPack,
        modelId: 'embed-v1',
      }),
    /pack fingerprint mismatch/
  );

  const sidecarForVersionA = {
    ...sidecarForOriginal,
    packFingerprint: createPackFingerprint(versionShiftedA),
  };

  assert.throws(
    () =>
      validateSidecarForPack({
        sidecar: sidecarForVersionA,
        pack: versionShiftedB,
        modelId: 'embed-v1',
      }),
    /pack fingerprint mismatch/
  );
});
