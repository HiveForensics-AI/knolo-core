import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { buildPack, mountPackFromBuffer, query } from '../dist/index.js';
import { mountPack } from '../dist/node.js';

test('Node mountPack reads platform-native file URLs with encoded filenames', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'knolo-node-pack-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filePath = path.join(directory, '知识 policy #1%.knolo');
  const text = 'The refund window is 30 days.';
  const bytes = await buildPack(
    [{ id: 'refund-policy', namespace: 'support', text }],
    { format: 4, graph: { enabled: false } }
  );
  await writeFile(filePath, bytes);

  const pack = await mountPack({ src: pathToFileURL(filePath).href });
  const hits = query(pack, 'refund', { topK: 1 });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].text, text);
  assert.equal(hits[0].source, 'refund-policy');
  assert.equal(hits[0].namespace, 'support');
});

test('Node mountPack rejects encoded path separators in file URLs', async () => {
  await assert.rejects(mountPack({ src: 'file:///invalid%2Fpolicy.knolo' }), {
    code: 'ERR_INVALID_FILE_URL_PATH',
  });
});

function buildLegacySection(bytes) {
  const out = new Uint8Array(4 + bytes.length);
  new DataView(out.buffer).setUint32(0, bytes.length, true);
  out.set(bytes, 4);
  return out;
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out.buffer;
}

test('legacy pack parser validates 4-byte postings length and semantic section slice bounds', () => {
  const enc = new TextEncoder();
  const meta = buildLegacySection(
    enc.encode(JSON.stringify({ version: 3, stats: { blocks: 1 } }))
  );
  const lex = buildLegacySection(enc.encode(JSON.stringify([])));
  const blocks = buildLegacySection(enc.encode(JSON.stringify(['hello'])));

  // 1. postCount = 10 requires 40 bytes, but only 12 bytes follow.
  const badPostHeader = new Uint8Array(16);
  new DataView(badPostHeader.buffer).setUint32(0, 10, true);
  const truncatedPostings = concatBytes([meta, lex, badPostHeader]);
  assert.throws(
    () => mountPackFromBuffer(truncatedPostings),
    /Invalid or truncated pack: postings exceeds payload/
  );

  // 2. Semantic section with negative vectors.byteOffset must fail closed instead of reading prior sections.
  const emptyPostings = new Uint8Array(4);
  const semNeg = buildLegacySection(
    enc.encode(
      JSON.stringify({
        version: 1,
        encoding: 'int8_l2norm',
        dims: 4,
        blocks: { vectors: { byteOffset: -16, length: 4 } },
      })
    )
  );
  const semBlob = buildLegacySection(new Uint8Array(4));
  const negativeSemantic = concatBytes([
    meta,
    lex,
    emptyPostings,
    blocks,
    semNeg,
    semBlob,
  ]);
  assert.throws(
    () => mountPackFromBuffer(negativeSemantic),
    /Invalid legacy semantic section bounds/
  );

  // 3. Semantic section with out-of-bounds scales slice must fail closed with structured error.
  const semOobScale = buildLegacySection(
    enc.encode(
      JSON.stringify({
        version: 1,
        encoding: 'int8_l2norm',
        dims: 4,
        blocks: {
          vectors: { byteOffset: 0, length: 4 },
          scales: { byteOffset: 2, length: 4 },
        },
      })
    )
  );
  const oobScaleSemantic = concatBytes([
    meta,
    lex,
    emptyPostings,
    blocks,
    semOobScale,
    semBlob,
  ]);
  assert.throws(
    () => mountPackFromBuffer(oobScaleSemantic),
    /Invalid legacy semantic section bounds/
  );
});
