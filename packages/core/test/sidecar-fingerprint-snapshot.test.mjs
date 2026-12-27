import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPackFingerprint,
  validateSidecarForPack,
} from '../dist/index.js';

const basePack = {
  meta: { version: 4 },
  docIds: ['doc-1', null],
  blocks: ['hello world', 'second block'],
};

test('createPackFingerprint snapshots valid plain packs and null-prototype packs consistently', () => {
  const expected = createPackFingerprint(basePack);
  assert.match(expected, /^fnv1a-[0-9a-f]{8}$/);

  const nullProtoPack = Object.assign(Object.create(null), {
    meta: Object.assign(Object.create(null), { version: 4 }),
    docIds: ['doc-1', null],
    blocks: ['hello world', 'second block'],
  });
  assert.equal(createPackFingerprint(nullProtoPack), expected);

  const withoutOptional = createPackFingerprint({ blocks: ['only'] });
  assert.equal(
    createPackFingerprint({ meta: {}, docIds: [], blocks: ['only'] }),
    withoutOptional
  );
});

test('createPackFingerprint rejects inherited prototypes, non-plain objects, and invalid meta.version', () => {
  assert.throws(() => createPackFingerprint(null));
  assert.throws(() => createPackFingerprint([]));
  assert.throws(() => createPackFingerprint(Object.create(basePack)));

  const customProtoPack = { blocks: ['hello'] };
  Object.setPrototypeOf(customProtoPack, {
    meta: { version: 4 },
    docIds: ['doc-1'],
  });
  assert.throws(() => createPackFingerprint(customProtoPack));

  assert.throws(() =>
    createPackFingerprint({ ...basePack, meta: Object.create({ version: 4 }) })
  );
  assert.throws(() => createPackFingerprint({ ...basePack, meta: null }));

  for (const badVersion of [-0, -1, Number.NaN, Infinity, 1.5, '4']) {
    assert.throws(() =>
      createPackFingerprint({ ...basePack, meta: { version: badVersion } })
    );
  }
});

test('createPackFingerprint rejects non-arrays, sparse holes, and invalid element types', () => {
  assert.throws(() => createPackFingerprint({ meta: { version: 1 } }));
  assert.throws(() =>
    createPackFingerprint({ ...basePack, blocks: 'hello world' })
  );
  assert.throws(() => createPackFingerprint({ ...basePack, docIds: 'doc-1' }));
  assert.throws(() =>
    createPackFingerprint({
      ...basePack,
      blocks: {
        *[Symbol.iterator]() {
          yield 'hello';
        },
      },
    })
  );

  const sparseBlocks = new Array(2);
  sparseBlocks[1] = 'second';
  Object.setPrototypeOf(
    sparseBlocks,
    Object.assign(Object.create(Array.prototype), { 0: 'inherited' })
  );
  assert.throws(() =>
    createPackFingerprint({ ...basePack, blocks: sparseBlocks })
  );

  const sparseDocIds = new Array(2);
  sparseDocIds[1] = 'doc-2';
  assert.throws(() =>
    createPackFingerprint({ ...basePack, docIds: sparseDocIds })
  );

  assert.throws(() => createPackFingerprint({ ...basePack, blocks: [null] }));
  assert.throws(() =>
    createPackFingerprint({ ...basePack, blocks: [{ toString: () => 'x' }] })
  );
  assert.throws(() =>
    createPackFingerprint({ ...basePack, docIds: [undefined] })
  );
  assert.throws(() => createPackFingerprint({ ...basePack, docIds: [123] }));
});

test('createPackFingerprint reads each own property once and validateSidecarForPack rejects bad packs', () => {
  let metaReads = 0;
  let versionReads = 0;
  let docIdsReads = 0;
  let blocksReads = 0;
  let block0Reads = 0;

  const blocks = [];
  Object.defineProperty(blocks, 0, {
    enumerable: true,
    get() {
      block0Reads += 1;
      return 'hello world';
    },
  });

  const meta = {};
  Object.defineProperty(meta, 'version', {
    enumerable: true,
    get() {
      versionReads += 1;
      return 4;
    },
  });

  const pack = {};
  Object.defineProperty(pack, 'meta', {
    enumerable: true,
    get() {
      metaReads += 1;
      return meta;
    },
  });
  Object.defineProperty(pack, 'docIds', {
    enumerable: true,
    get() {
      docIdsReads += 1;
      return ['doc-1'];
    },
  });
  Object.defineProperty(pack, 'blocks', {
    enumerable: true,
    get() {
      blocksReads += 1;
      return blocks;
    },
  });

  const fp = createPackFingerprint(pack);
  assert.equal(
    fp,
    createPackFingerprint({
      meta: { version: 4 },
      docIds: ['doc-1'],
      blocks: ['hello world'],
    })
  );
  assert.equal(metaReads, 1);
  assert.equal(versionReads, 1);
  assert.equal(docIdsReads, 1);
  assert.equal(blocksReads, 1);
  assert.equal(block0Reads, 1);

  assert.throws(() =>
    validateSidecarForPack({
      sidecar: {
        version: 1,
        packFingerprint: fp,
        modelId: 'embed-v1',
        dimension: 2,
        metric: 'cosine',
        createdAt: '2026-12-20T00:00:00.000Z',
        blocks: [{ blockId: 0, vector: [0.6, 0.8] }],
      },
      pack: Object.create(basePack),
      modelId: 'embed-v1',
    })
  );
});
