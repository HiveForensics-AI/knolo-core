import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import { mountPack, mountPackFromBuffer } from '../dist/pack.runtime.js';

function u32le(value) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(value, 0);
  return buf;
}

function legacySection(obj) {
  const bytes = Buffer.from(JSON.stringify(obj), 'utf8');
  return Buffer.concat([u32le(bytes.length), bytes]);
}

function toExactArrayBuffer(buf) {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

test('runtime mountPack rejects non-OK HTTP responses and still mounts 200 responses', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  const built = await buildPack([{ text: 'hello runtime pack' }]);
  const packBytes = built instanceof Uint8Array ? built : built.bytes;

  globalThis.fetch = async () =>
    new Response('not found', { status: 404, statusText: 'Not Found' });
  await assert.rejects(
    () => mountPack({ src: 'https://example.invalid/missing.knolo' }),
    /HTTP 404 Not Found/
  );

  globalThis.fetch = async () => new Response(packBytes, { status: 200 });
  const mounted = await mountPack({ src: 'https://example.invalid/ok.knolo' });
  assert.deepEqual(mounted.blocks, ['hello runtime pack']);
});

test('mountPackFromBuffer checks legacy postings byte size (postCount * 4) before allocating', () => {
  const meta = legacySection({
    version: 1,
    stats: { docs: 1, blocks: 1, terms: 0 },
  });
  const lexicon = legacySection([]);
  // Declare 4 uint32 entries (16 bytes needed) while only 8 bytes remain.
  const payload = Buffer.concat([meta, lexicon, u32le(4), Buffer.alloc(8)]);
  assert.throws(
    () => mountPackFromBuffer(toExactArrayBuffer(payload)),
    /postings exceeds payload/
  );
});

test('mountPackFromBuffer rejects legacy semantic section bounds that exceed the semantic blob', () => {
  const meta = legacySection({
    version: 1,
    stats: { docs: 1, blocks: 1, terms: 0 },
  });
  const lexicon = legacySection([]);
  const postings = u32le(0);
  const blocks = legacySection(['hello']);
  const semHeader = legacySection({
    version: 1,
    modelId: 'test',
    dims: 4,
    encoding: 'int8_l2norm',
    perVectorScale: false,
    blocks: {
      vectors: { byteOffset: 0, length: 16 },
    },
  });
  const semBlob = Buffer.concat([u32le(4), Buffer.alloc(4)]);
  const trailing = Buffer.alloc(32, 0x41);
  const payload = Buffer.concat([
    meta,
    lexicon,
    postings,
    blocks,
    semHeader,
    semBlob,
    trailing,
  ]);
  assert.throws(
    () => mountPackFromBuffer(toExactArrayBuffer(payload)),
    /Invalid semantic vectors bounds/
  );
});
