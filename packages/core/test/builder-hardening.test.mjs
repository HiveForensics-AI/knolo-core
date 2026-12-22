import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { buildPack, mountPackFromBuffer } from '../dist/index.js';

function toArrayBuffer(bytes) {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
}

test('buildPack rejects inherited doc fields and snapshots doc getters once', async () => {
  const inheritedDoc = Object.create({
    text: 'inherited text should not pass',
    id: 'spoof',
    namespace: 'admin',
  });
  await assert.rejects(
    () => buildPack([inheritedDoc]),
    /"text" must be a non-empty string/
  );

  // Inherited id/heading/namespace on an object with own text are ignored, not indexed.
  const inheritedMetaDoc = Object.assign(
    Object.create({ id: 'spoof-id', heading: 'spoof-h', namespace: 'admin' }),
    { text: 'own body text' }
  );
  const bytes = await buildPack([inheritedMetaDoc], { format: 3 });
  const pack = mountPackFromBuffer(toArrayBuffer(bytes));
  assert.equal(pack.docIds[0], null);
  assert.equal(pack.namespaces[0], null);
  assert.equal(pack.headings[0], null);

  // Getter TOCTOU on doc.text must read once and never observe mutated values.
  let reads = 0;
  const getterDoc = {
    get text() {
      reads += 1;
      return reads === 1 ? 'stable first read' : 'mutated later read';
    },
  };
  const getterBytes = await buildPack([getterDoc], { format: 3 });
  assert.equal(reads, 1);
  const getterPack = mountPackFromBuffer(toArrayBuffer(getterBytes));
  assert.equal(getterPack.blocks[0], 'stable first read');
});

test('buildPack validates graph.maxEdgesPerDoc as a positive safe integer', async () => {
  const docs = [{ text: 'Knolo validates claim graph edge limits strictly.' }];
  for (const bad of [NaN, '1', 0, -5, 1.5, Infinity, -Infinity, null]) {
    await assert.rejects(
      () => buildPack(docs, { graph: { enabled: true, maxEdgesPerDoc: bad } }),
      /graph\.maxEdgesPerDoc must be a positive safe integer/
    );
  }
  const ok = await buildPack(docs, {
    format: 3,
    graph: { enabled: true, maxEdgesPerDoc: 4 },
  });
  assert.ok(ok.byteLength > 0);
});

test('buildPack validates semantic quantization, finite embeddings, dense/cross-realm/detached Float32Array, and snapshots semantic options once', async () => {
  const docs = [{ text: 'semantic validation document' }];

  for (const badQuant of ['bogus', null, [], 42]) {
    await assert.rejects(
      () =>
        buildPack(docs, {
          format: 3,
          semantic: {
            enabled: true,
            modelId: 'embed-v1',
            embeddings: [new Float32Array([1, 0])],
            quantization: badQuant,
          },
        }),
      /semantic\.quantization must be an object/
    );
  }

  await assert.rejects(
    () =>
      buildPack(docs, {
        format: 3,
        semantic: {
          enabled: true,
          modelId: 'embed-v1',
          embeddings: [new Float32Array([1, 0])],
          quantization: { type: 'int8_l2norm', perVectorScale: false },
        },
      }),
    /perVectorScale must be true/
  );

  // Non-finite embeddings (NaN/Infinity/-Infinity) must fail closed instead of zeroing out.
  for (const badVec of [
    new Float32Array([NaN, 1]),
    new Float32Array([Infinity, 1]),
    new Float32Array([-Infinity, 1]),
  ]) {
    await assert.rejects(
      () =>
        buildPack(docs, {
          format: 3,
          semantic: {
            enabled: true,
            modelId: 'embed-v1',
            embeddings: [badVec],
          },
        }),
      /must contain only finite numbers/
    );
  }

  // Malformed array-like / spoofed / sparse / detached embeddings fail cleanly before allocation.
  const sparse = new Array(1);
  const ab = new Float32Array([1, 2]).buffer;
  const detached = new Float32Array(ab);
  structuredClone(ab, { transfer: [ab] });

  for (const badEmbeddings of [
    [{ length: Infinity }],
    [{ length: -1 }],
    [Object.create(Float32Array.prototype)],
    sparse,
    [detached],
  ]) {
    await assert.rejects(
      () =>
        buildPack(docs, {
          format: 3,
          semantic: {
            enabled: true,
            modelId: 'embed-v1',
            embeddings: badEmbeddings,
          },
        }),
      /Float32Array/
    );
  }

  // Cross-realm Float32Array works, and enabled/modelId getters are read only once.
  const crossRealmVec = vm.runInNewContext('new Float32Array([0.6, 0.8])');
  let enabledReads = 0;
  let modelIdReads = 0;
  const semantic = {
    get enabled() {
      enabledReads += 1;
      return enabledReads === 1;
    },
    get modelId() {
      modelIdReads += 1;
      return modelIdReads === 1 ? 'cross-realm-v1' : 'tampered-model';
    },
    embeddings: [crossRealmVec],
  };
  const bytes = await buildPack(docs, { format: 3, semantic });
  assert.equal(enabledReads, 1);
  assert.equal(modelIdReads, 1);
  const pack = mountPackFromBuffer(toArrayBuffer(bytes));
  assert.equal(pack.semantic?.modelId, 'cross-realm-v1');
});
