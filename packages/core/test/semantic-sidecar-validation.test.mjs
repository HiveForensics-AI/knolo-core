import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPackFingerprint,
  parseSidecar,
  validateSidecarForPack,
} from '../dist/index.js';

const basePack = {
  meta: { version: 4 },
  docIds: ['doc-1'],
  blocks: ['hello world'],
};

function makeSidecar(overrides = {}) {
  return {
    version: 1,
    packFingerprint: createPackFingerprint(basePack),
    modelId: 'embed-v1',
    dimension: 2,
    metric: 'cosine',
    createdAt: '2026-12-19T00:00:00.000Z',
    blocks: [{ blockId: 0, vector: [0.6, 0.8] }],
    ...overrides,
  };
}

test('parseSidecar validates shape, own fields, dimensions, and unique blockIds', () => {
  const valid = parseSidecar(JSON.stringify(makeSidecar()));
  assert.equal(valid.modelId, 'embed-v1');
  assert.equal(valid.blocks.length, 1);

  for (const badRaw of [
    null,
    123,
    'null',
    '[]',
    JSON.stringify(makeSidecar({ packFingerprint: '' })),
    JSON.stringify(makeSidecar({ modelId: '   ' })),
    JSON.stringify(makeSidecar({ dimension: 0 })),
    JSON.stringify(makeSidecar({ createdAt: '' })),
    JSON.stringify(makeSidecar({ blocks: 'bad' })),
    JSON.stringify(makeSidecar({ blocks: [{ blockId: -1, vector: [1, 0] }] })),
    JSON.stringify(makeSidecar({ blocks: [{ blockId: 0, vector: [1] }] })),
    JSON.stringify(
      makeSidecar({
        blocks: [
          { blockId: 0, vector: [1, 0] },
          { blockId: 0, vector: [0, 1] },
        ],
      })
    ),
  ]) {
    assert.throws(() => parseSidecar(badRaw));
  }
});

test('validateSidecarForPack rejects inherited fields, sparse vectors, non-finite values, and blank modelId', () => {
  const validSidecar = makeSidecar();
  validateSidecarForPack({
    sidecar: validSidecar,
    pack: basePack,
    modelId: 'embed-v1',
  });

  assert.throws(() =>
    validateSidecarForPack(
      Object.create({
        sidecar: validSidecar,
        pack: basePack,
        modelId: 'embed-v1',
      })
    )
  );
  assert.throws(() =>
    validateSidecarForPack({
      sidecar: Object.create(validSidecar),
      pack: basePack,
      modelId: 'embed-v1',
    })
  );
  assert.throws(() =>
    validateSidecarForPack({
      sidecar: makeSidecar({ modelId: undefined }),
      pack: basePack,
      modelId: undefined,
    })
  );

  const sparseVec = new Array(2);
  sparseVec[0] = 1;
  assert.throws(() =>
    validateSidecarForPack({
      sidecar: makeSidecar({ blocks: [{ blockId: 0, vector: sparseVec }] }),
      pack: basePack,
      modelId: 'embed-v1',
    })
  );
  assert.throws(() =>
    validateSidecarForPack({
      sidecar: makeSidecar({ blocks: [{ blockId: 0, vector: [NaN, 1] }] }),
      pack: basePack,
      modelId: 'embed-v1',
    })
  );
});
