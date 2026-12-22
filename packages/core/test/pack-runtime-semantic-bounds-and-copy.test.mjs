import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hasSemantic,
  mountPack,
  mountPackFromBuffer,
} from '../dist/pack.runtime.js';

const encoder = new TextEncoder();

function buildLegacyPack({
  meta = { version: 2, stats: { docs: 1, blocks: 1, terms: 1 } },
  lexicon = [['hello', 0]],
  postings = [0, 0xffffffff],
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
  const writeSection = (bytes) => {
    dv.setUint32(off, bytes.length, true);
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
    writeSection(semanticBlob);
  }
  return out;
}

test('pack.runtime rejects overlapping semantic vectors/scales and copies vecs away from caller buffer', () => {
  const overlapping = buildLegacyPack({
    semanticHeader: {
      version: 1,
      encoding: 'int8_l2norm',
      dims: 4,
      perVectorScale: true,
      blocks: {
        vectors: { byteOffset: 0, length: 4 },
        scales: { byteOffset: 2, length: 1 },
      },
    },
    semanticBlob: new Uint8Array([1, 2, 3, 4]),
  });
  assert.throws(
    () => mountPackFromBuffer(overlapping.buffer),
    /vectors and scales overlap/i
  );

  const valid = buildLegacyPack({
    semanticHeader: {
      version: 1,
      encoding: 'int8_l2norm',
      dims: 4,
      perVectorScale: true,
      blocks: {
        vectors: { byteOffset: 0, length: 4 },
        scales: { byteOffset: 4, length: 1 },
      },
    },
    semanticBlob: new Uint8Array([10, 20, 30, 40, 0, 0x3c]),
  });
  const pack = mountPackFromBuffer(valid.buffer);
  assert.deepEqual([...pack.semantic.vecs], [10, 20, 30, 40]);
  valid.fill(0);
  assert.deepEqual([...pack.semantic.vecs], [10, 20, 30, 40]);
});

test('pack.runtime rejects falsy malformed meta.agents, validates scales in hasSemantic, and blocks unsafe URLs', async () => {
  for (const badAgents of [null, false, 0, '']) {
    const bytes = buildLegacyPack({
      meta: {
        version: 2,
        stats: { docs: 1, blocks: 1, terms: 1 },
        agents: badAgents,
      },
    });
    assert.throws(() => mountPackFromBuffer(bytes.buffer));
  }

  assert.equal(
    hasSemantic({
      semantic: { dims: 4, perVectorScale: true, vecs: new Int8Array(4) },
    }),
    false
  );
  assert.equal(
    hasSemantic({
      semantic: {
        dims: 4,
        perVectorScale: true,
        vecs: new Int8Array(4),
        scales: new Uint16Array(2),
      },
    }),
    false
  );

  for (const badUrl of [
    'javascript:alert(1)',
    'file:///etc/passwd',
    'https://user:pass@example.com/pack.knolo',
    'https://example.com/pack\n.knolo',
  ]) {
    await assert.rejects(() => mountPack({ src: badUrl }), TypeError);
  }
});
