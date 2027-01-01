import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, isPackV4, mountPack } from '../dist/index.js';

const VALID_DOCS = [{ id: 'doc-1', text: 'Knolo deterministic pack builder.' }];

function toArrayBuffer(bytes) {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

test('buildPack rejects unsupported format values instead of silently building v4', async () => {
  for (const format of [2, 5, 0, -1, '3', null]) {
    await assert.rejects(() => buildPack(VALID_DOCS, { format }), /format/i);
  }
  const v3 = await buildPack(VALID_DOCS, { format: 3 });
  const v4 = await buildPack(VALID_DOCS, { format: 4 });
  assert.equal(isPackV4(toArrayBuffer(v3)), false);
  assert.equal(isPackV4(toArrayBuffer(v4)), true);
  assert.equal((await mountPack({ src: v3 })).blocks[0], VALID_DOCS[0].text);
  assert.equal((await mountPack({ src: v4 })).blocks[0], VALID_DOCS[0].text);
});

test('buildPack rejects non-object options and falsy malformed agents or semantic options', async () => {
  await assert.rejects(() => buildPack(VALID_DOCS, null), /options/i);
  await assert.rejects(() => buildPack(VALID_DOCS, []), /options/i);

  for (const agents of [null, false, 0, '']) {
    await assert.rejects(() => buildPack(VALID_DOCS, { agents }));
  }

  for (const semantic of [null, false, 0, '', []]) {
    await assert.rejects(() => buildPack(VALID_DOCS, { semantic }), /semantic/i);
  }

  await assert.rejects(
    () =>
      buildPack(VALID_DOCS, {
        semantic: { enabled: 'yes', modelId: 'm', embeddings: [new Float32Array([1])] },
      }),
    /semantic/i
  );

  await assert.rejects(
    () =>
      buildPack(VALID_DOCS, {
        semantic: { enabled: true, modelId: '   ', embeddings: [new Float32Array([1, 0])] },
      }),
    /modelId/i
  );
});

test('buildPack rejects sparse docs arrays and array doc entries', async () => {
  const sparse = new Array(2);
  sparse[1] = VALID_DOCS[0];
  await assert.rejects(() => buildPack(sparse), /Invalid doc at index 0/);
  await assert.rejects(() => buildPack([[]]), /Invalid doc at index 0/);
});

test('buildPack ignores inherited option properties', async () => {
  const inherited = Object.create({ format: 3, agents: null, semantic: null });
  const bytes = await buildPack(VALID_DOCS, inherited);
  assert.equal(isPackV4(toArrayBuffer(bytes)), true);
  const pack = await mountPack({ src: bytes });
  assert.equal(pack.blocks[0], VALID_DOCS[0].text);
});
