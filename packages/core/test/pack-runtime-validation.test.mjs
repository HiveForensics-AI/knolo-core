import assert from 'node:assert/strict';
import test from 'node:test';
import {
  mountPack,
  mountPackFromBuffer,
  toArrayBuffer,
} from '../dist/pack.runtime.js';

const encoder = new TextEncoder();

function buildLegacyPack({
  meta = { version: 2, stats: { docs: 1, blocks: 1, terms: 1 } },
  lexicon = [['hello', 0]],
  postings = [0, 0xffffffff],
  postCountOverride,
  blocks = ['hello world'],
  semanticHeader,
  semanticBlob,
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
  dv.setUint32(off, postCountOverride ?? postings.length, true);
  off += 4;
  out.set(postBytes, off);
  off += postBytes.length;
  writeSection(blocksBytes);
  if (semHeaderBytes && semanticBlob) {
    writeSection(semHeaderBytes);
    writeSection(semanticBlob);
  }
  return out.buffer;
}

test('pack.runtime mounts valid legacy packs and rejects postings byte-length overflow and semantic out-of-bounds slices', async () => {
  const validBuf = buildLegacyPack();
  const mounted = mountPackFromBuffer(validBuf);
  assert.equal(mounted.meta.version, 2);
  assert.equal(mounted.lexicon.get('hello'), 0);
  assert.deepEqual(mounted.blocks, ['hello world']);

  // Valid mountPack({ src }) with Uint8Array works cleanly.
  const viaMount = await mountPack({ src: new Uint8Array(validBuf) });
  assert.deepEqual(viaMount.blocks, ['hello world']);

  // postCount=10 fits as a byte count (< remaining bytes) but needs 40 bytes -> must fail with payload error, not DataView RangeError.
  const overflowPostings = buildLegacyPack({
    postings: [0],
    postCountOverride: 10,
  });
  assert.throws(
    () => mountPackFromBuffer(overflowPostings),
    /postings exceeds payload/i
  );

  // Semantic section whose vectors or scales exceed blob.byteLength must fail closed instead of reading adjacent buffer memory.
  const badVecPack = buildLegacyPack({
    semanticHeader: {
      version: 1,
      encoding: 'int8_l2norm',
      dims: 4,
      blocks: { vectors: { byteOffset: 0, length: 16 } },
    },
    semanticBlob: new Uint8Array(4),
  });
  assert.throws(
    () => mountPackFromBuffer(badVecPack),
    /semantic vector bounds/i
  );

  const badScalePack = buildLegacyPack({
    semanticHeader: {
      version: 1,
      encoding: 'int8_l2norm',
      dims: 2,
      perVectorScale: true,
      blocks: {
        vectors: { byteOffset: 0, length: 2 },
        scales: { byteOffset: 2, length: 4 },
      },
    },
    semanticBlob: new Uint8Array(4),
  });
  assert.throws(
    () => mountPackFromBuffer(badScalePack),
    /semantic scale bounds/i
  );

  // Non-ArrayBuffer, invalid options/inherited src, and invalid lexicon fail closed.
  assert.throws(() => mountPackFromBuffer(null), TypeError);
  assert.throws(() => toArrayBuffer('bad'), TypeError);
  await assert.rejects(() => mountPack(null), TypeError);
  await assert.rejects(
    () => mountPack(Object.create({ src: new Uint8Array(validBuf) })),
    TypeError
  );
  assert.throws(
    () => mountPackFromBuffer(buildLegacyPack({ lexicon: { hello: 0 } })),
    /Invalid legacy pack lexicon/i
  );

  // SharedArrayBuffer-backed Uint8Array converts to a real ArrayBuffer copy.
  if (typeof SharedArrayBuffer !== 'undefined') {
    const sab = new SharedArrayBuffer(4);
    new Uint8Array(sab).set([1, 2, 3, 4]);
    const converted = toArrayBuffer(new Uint8Array(sab));
    assert.equal(converted instanceof ArrayBuffer, true);
    assert.deepEqual([...new Uint8Array(converted)], [1, 2, 3, 4]);
  }
});

test('mountPack names a failed request and a path that is not a URL', async (t) => {
  const offline = new TypeError('fetch failed');
  t.mock.method(globalThis, 'fetch', async () => {
    throw offline;
  });

  await assert.rejects(
    mountPack({ src: 'https://packs.example/knowledge.knolo' }),
    (error) => {
      assert.match(error.message, /^Failed to fetch pack: /);
      assert.doesNotMatch(error.message, /React Native|takes a URL/);
      assert.equal(error.cause, offline);
      return true;
    }
  );

  for (const src of ['./dist/knowledge.knolo', 'C:\\packs\\a.knolo']) {
    await assert.rejects(mountPack({ src }), (error) => {
      assert.match(error.message, /takes a URL or bytes.*@knolo\/core\/node/);
      assert.equal(error.cause, offline);
      return true;
    });
  }

  // In a web page the same relative path is a URL.
  globalThis.location = new URL('https://app.example/');
  t.after(() => delete globalThis.location);
  await assert.rejects(
    mountPack({ src: './dist/knowledge.knolo' }),
    /^Error: Failed to fetch pack: /
  );
});
