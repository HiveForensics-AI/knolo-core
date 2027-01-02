import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildPack, migrateV4ToV5 } from '../dist/index.js';
import {
  hasSemantic,
  mountPack,
  mountPackFromBuffer,
  toArrayBuffer,
} from '../dist/pack.runtime.js';

const encoder = new TextEncoder();

function buildLegacyPack({
  meta = { version: 2, stats: { docs: 1, blocks: 1, terms: 1 } },
  lexicon = [['hello', 0]],
  postings = [0, 0xffffffff],
  blocks = ['hello world'],
  semanticHeader,
  semanticBlob,
  semanticBlobLenOverride,
} = {}) {
  const metaBytes = encoder.encode(JSON.stringify(meta));
  const lexBytes = encoder.encode(JSON.stringify(lexicon));
  const postBytes = new Uint8Array(postings.length * 4);
  const postDv = new DataView(postBytes.buffer);
  postings.forEach((v, i) => postDv.setUint32(i * 4, v, true));
  const blocksBytes = encoder.encode(JSON.stringify(blocks));
  const semHeaderBytes = semanticHeader
    ? encoder.encode(JSON.stringify(semanticHeader))
    : null;

  let total =
    4 +
    metaBytes.length +
    4 +
    lexBytes.length +
    4 +
    postBytes.length +
    4 +
    blocksBytes.length;
  if (semHeaderBytes && semanticBlob) {
    total += 4 + semHeaderBytes.length + 4 + semanticBlob.length;
  }

  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  let off = 0;
  const writeSection = (bytes, lenOverride) => {
    dv.setUint32(off, lenOverride ?? bytes.length, true);
    off += 4;
    out.set(bytes, off);
    off += bytes.length;
  };
  writeSection(metaBytes);
  writeSection(lexBytes);
  dv.setUint32(off, postings.length, true);
  off += 4;
  out.set(postBytes, off);
  off += postBytes.length;
  writeSection(blocksBytes);
  if (semHeaderBytes && semanticBlob) {
    writeSection(semHeaderBytes);
    writeSection(semanticBlob, semanticBlobLenOverride);
  }
  return out.buffer;
}

test('pack.runtime validates legacy semantic dims, vector/scale alignment, scale type, and truncated semantic blobs', () => {
  // Valid aligned semantic section succeeds.
  const validSem = buildLegacyPack({
    semanticHeader: {
      version: 1,
      encoding: 'int8_l2norm',
      dims: 4,
      perVectorScale: true,
      modelId: 'test-model',
      blocks: {
        vectors: { byteOffset: 0, length: 4 },
        scales: { byteOffset: 4, length: 1 },
      },
    },
    semanticBlob: new Uint8Array(6),
  });
  const mounted = mountPackFromBuffer(validSem);
  assert.equal(hasSemantic(mounted), true);
  assert.equal(mounted.semantic.dims, 4);

  // Invalid dims (negative, 0, fractional, non-number) fail closed.
  for (const badDims of [-4, 0, 1.5, 'abc', null]) {
    const buf = buildLegacyPack({
      semanticHeader: {
        version: 1,
        encoding: 'int8_l2norm',
        dims: badDims,
        blocks: { vectors: { byteOffset: 0, length: 4 } },
      },
      semanticBlob: new Uint8Array(4),
    });
    assert.throws(() => mountPackFromBuffer(buf), /semantic dimensions/i);
  }

  // Vector length not equal to blocks.length * dims fails closed.
  const misalignedVecs = buildLegacyPack({
    semanticHeader: {
      version: 1,
      encoding: 'int8_l2norm',
      dims: 4,
      blocks: { vectors: { byteOffset: 0, length: 3 } },
    },
    semanticBlob: new Uint8Array(4),
  });
  assert.throws(() => mountPackFromBuffer(misalignedVecs), /semantic dimensions|alignment/i);

  // Primitive string scales must not coerce via scales.length.
  const primitiveScales = buildLegacyPack({
    semanticHeader: {
      version: 1,
      encoding: 'int8_l2norm',
      dims: 4,
      blocks: {
        vectors: { byteOffset: 0, length: 4 },
        scales: 'ab',
      },
    },
    semanticBlob: new Uint8Array(8),
  });
  assert.throws(() => mountPackFromBuffer(primitiveScales), /semantic scale bounds/i);

  // Truncated semantic blob after valid semantic header must throw instead of silently returning semantic: undefined.
  const truncatedSemBlob = buildLegacyPack({
    semanticHeader: {
      version: 1,
      encoding: 'int8_l2norm',
      dims: 4,
      blocks: { vectors: { byteOffset: 0, length: 4 } },
    },
    semanticBlob: new Uint8Array(2),
    semanticBlobLenOverride: 100,
  });
  assert.throws(() => mountPackFromBuffer(truncatedSemBlob), /semantic blob exceeds payload/i);
});

test('pack.runtime rejects malformed legacy blocks, duplicate lexicon terms, and invalid meta.stats.blocks', () => {
  assert.throws(
    () => mountPackFromBuffer(buildLegacyPack({ blocks: { not: 'array' } })),
    /Invalid legacy pack blocks/i
  );
  assert.throws(
    () => mountPackFromBuffer(buildLegacyPack({ blocks: ['hello', 123] })),
    /Invalid legacy pack blocks/i
  );
  assert.throws(
    () =>
      mountPackFromBuffer(
        buildLegacyPack({
          blocks: [{ text: 'hello', len: -5 }],
        })
      ),
    /Invalid legacy pack block entry/i
  );
  assert.throws(
    () =>
      mountPackFromBuffer(
        buildLegacyPack({
          lexicon: [
            ['hello', 0],
            ['hello', 1],
          ],
        })
      ),
    /duplicate term/i
  );
  assert.throws(
    () =>
      mountPackFromBuffer(
        buildLegacyPack({
          meta: { version: 2, stats: { docs: 1, blocks: null, terms: 1 } },
        })
      ),
    /Invalid legacy pack block count/i
  );
  assert.throws(
    () =>
      mountPackFromBuffer(
        buildLegacyPack({
          meta: { version: 2, stats: 'corrupt' },
        })
      ),
    /metadata stats/i
  );
});

test('pack.runtime accepts cross-realm buffers, rejects detached buffers and blank/NUL URLs, and hardens hasSemantic', async () => {
  const validBuf = buildLegacyPack();

  // Cross-realm ArrayBuffer and Uint8Array work cleanly in toArrayBuffer and mountPackFromBuffer.
  const crossRealmAb = vm.runInNewContext(
    'new Uint8Array(src).buffer',
    { src: new Uint8Array(validBuf) }
  );
  const crossRealmU8 = vm.runInNewContext(
    'new Uint8Array(src)',
    { src: new Uint8Array(validBuf) }
  );
  assert.equal(toArrayBuffer(crossRealmAb) instanceof ArrayBuffer, true);
  assert.equal(toArrayBuffer(crossRealmU8) instanceof ArrayBuffer, true);
  assert.deepEqual(mountPackFromBuffer(crossRealmAb).blocks, ['hello world']);

  // Detached ArrayBuffer and detached Uint8Array fail closed instead of returning detached buffers.
  const detachedAb = new ArrayBuffer(16);
  const detachedU8 = new Uint8Array(detachedAb);
  structuredClone(detachedAb, { transfer: [detachedAb] });
  assert.throws(() => toArrayBuffer(detachedAb), TypeError);
  assert.throws(() => toArrayBuffer(detachedU8), TypeError);
  assert.throws(() => mountPackFromBuffer(detachedAb), TypeError);

  // Blank or NUL string URLs fail closed before fetch.
  await assert.rejects(() => mountPack({ src: '   ' }), TypeError);
  await assert.rejects(() => mountPack({ src: 'https://example.com/a\0b.knolo' }), TypeError);

  // hasSemantic safely returns false for malformed, inherited, non-finite, or detached semantic records.
  assert.equal(hasSemantic(null), false);
  assert.equal(hasSemantic({ semantic: { dims: 4 } }), false);
  assert.equal(hasSemantic({ semantic: { dims: Infinity, vecs: new Int8Array(4) } }), false);
  assert.equal(
    hasSemantic(Object.create({ semantic: { dims: 4, vecs: new Int8Array(4) } })),
    false
  );
  const semBuf = new ArrayBuffer(4);
  const detachedVecs = new Int8Array(semBuf);
  structuredClone(semBuf, { transfer: [semBuf] });
  assert.equal(hasSemantic({ semantic: { dims: 4, vecs: detachedVecs } }), false);
});

test('mountPack names a V5 image and text instead of reporting a truncated pack', async () => {
  const v4 = await buildPack([{ id: 'a', text: 'Valve pressure passed.' }]);
  const { image } = await migrateV4ToV5(v4);
  await assert.rejects(
    mountPack({ src: image }),
    /V5 Knowledge Image.*mountKnowledgeImageV5\(\)/
  );

  const texts = [
    '<!doctype html>\n<html lang="en"><body>Not found</body></html>',
    '{"error":"The pack does not exist."}',
    'version https://git-lfs.github.com/spec/v1\noid sha256:4d7a\nsize 12\n',
    'Not Found',
    'DB_PASSWORD=hunter2hunter2\n',
  ];
  for (const text of texts) {
    await assert.rejects(
      mountPack({ src: new TextEncoder().encode(text) }),
      (error) => {
        assert.match(error.message, /^Invalid or truncated pack: .*text file/);
        // The file can hold a secret, so its content stays out of the message.
        assert.equal(error.message.includes(text.slice(0, 9)), false);
        return true;
      }
    );
  }

  // A pack that really is cut off keeps its own error.
  const legacy = await buildPack([{ text: 'Valve pressure passed.' }], {
    format: 3,
  });
  assert.equal((await mountPack({ src: legacy })).blocks.length, 1);
  await assert.rejects(
    mountPack({ src: legacy.slice(0, 40) }),
    /^Error: Invalid or truncated pack: metadata exceeds payload\.$/
  );
});
